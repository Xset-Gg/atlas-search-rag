"""Grounded question answering.

Pipeline: hybrid retrieve -> relevance gate (refuse if unsupported) -> context assembly -> answer -> citations.

Two answer modes are always distinguished in the response:
* ``extractive`` - local, deterministic: the most query-relevant sentences from the retrieved passages,
  each tagged with the passage number it came from. No LLM is used.
* ``llm`` - only when LLM_API_KEY is configured: an OpenAI-compatible chat completion constrained to the
  retrieved passages. If the model reports insufficient context, the request is refused.
"""

from __future__ import annotations

import logging
import re
from dataclasses import asdict, dataclass, field
from time import perf_counter

import httpx

from .config import get_settings
from .retrieval import SearchHit, search
from .text_processing import analyze, split_sentences

logger = logging.getLogger(__name__)

REFUSAL_TEXT = (
    "I couldn't find this in your uploaded documents, so I won't answer from outside knowledge. "
    "Try rephrasing the question, or upload a document that covers this topic."
)
MAX_EXTRACTIVE_SENTENCES = 3
EXTRACTIVE_MIN_RATIO = 0.85  # a sentence must score at least 85% of the best sentence to be quoted
PARTIAL_COVERAGE = 0.5  # below this share of question terms covered, the answer is flagged as partial
SNIPPET_CHARS = 280
SYSTEM_PROMPT = (
    "You answer questions strictly from the numbered passages provided. Cite supporting passages inline "
    "with their numbers in square brackets, for example [2]. If the passages do not contain the answer, "
    "reply with exactly INSUFFICIENT_CONTEXT and nothing else. Never use outside knowledge."
)
_CITATION_RE = re.compile(r"\[(\d+)\]")


@dataclass
class Citation:
    number: int
    chunk_id: int
    document_id: str
    filename: str
    page: int | None
    chunk_index: int
    snippet: str
    relevance: float


@dataclass
class Answer:
    text: str
    mode: str  # "extractive" | "llm" | "refusal"
    model: str | None
    refused: bool
    citations: list[Citation] = field(default_factory=list)
    top_relevance: float = 0.0
    latency_ms: float = 0.0
    llm_error: str | None = None
    partial: bool = False

    def to_dict(self) -> dict:
        return asdict(self)


def _snippet(text: str) -> str:
    return text if len(text) <= SNIPPET_CHARS else text[: SNIPPET_CHARS - 1].rstrip() + "…"


def _select_context(hits: list[SearchHit], max_chars: int) -> list[SearchHit]:
    selected: list[SearchHit] = []
    seen: set[str] = set()
    total = 0
    for hit in hits:
        fingerprint = hit.text[:200]
        if fingerprint in seen:
            continue
        if selected and total + len(hit.text) > max_chars:
            break
        selected.append(hit)
        seen.add(fingerprint)
        total += len(hit.text)
    return selected


def _citation(number: int, hit: SearchHit) -> Citation:
    return Citation(
        number=number,
        chunk_id=hit.chunk_id,
        document_id=hit.document_id,
        filename=hit.filename,
        page=hit.page,
        chunk_index=hit.chunk_index,
        snippet=_snippet(hit.text),
        relevance=hit.relevance,
    )


PARTIAL_PREFIX = (
    "The documents only partly address this question. The closest matching passages say: "
)


def _extractive_answer(question: str, contexts: list[SearchHit]) -> tuple[str, list[int], bool] | None:
    question_terms = set(analyze(question))
    if not question_terms:
        return None
    scored: list[tuple[float, int, str]] = []
    for position, hit in enumerate(contexts):
        for sentence in split_sentences(hit.text):
            overlap = question_terms & set(analyze(sentence))
            if not overlap:
                continue
            score = len(overlap) / len(question_terms) + 0.05 * hit.relevance
            scored.append((score, position, sentence))
    if not scored:
        return None

    scored.sort(key=lambda item: (-item[0], item[1]))
    best = scored[0][0]
    picked: list[tuple[int, str]] = []
    seen: set[str] = set()
    for score, position, sentence in scored:
        if score < best * EXTRACTIVE_MIN_RATIO:  # keep only sentences close to the best match
            break
        key = sentence.lower()
        if key in seen:
            continue
        seen.add(key)
        picked.append((position, sentence))
        if len(picked) >= MAX_EXTRACTIVE_SENTENCES:
            break
    covered: set[str] = set()
    for _, sentence in picked:
        covered |= question_terms & set(analyze(sentence))
    partial = len(covered) / len(question_terms) < PARTIAL_COVERAGE
    text = " ".join(f"{sentence} [{position + 1}]" for position, sentence in picked)
    if partial:
        text = PARTIAL_PREFIX + text
    used = sorted({position + 1 for position, _ in picked})
    return text, used, partial


def _llm_answer(question: str, contexts: list[SearchHit]) -> tuple[str, str]:
    settings = get_settings()
    passages = "\n\n".join(
        f"[{number}] ({hit.filename}{f', page {hit.page}' if hit.page else ''})\n{hit.text}"
        for number, hit in enumerate(contexts, start=1)
    )
    payload = {
        "model": settings.llm_model,
        "temperature": 0,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": f"Passages:\n\n{passages}\n\nQuestion: {question}"},
        ],
    }
    response = httpx.post(
        settings.llm_api_base.rstrip("/") + "/chat/completions",
        json=payload,
        headers={"Authorization": f"Bearer {settings.llm_api_key}"},
        timeout=settings.llm_timeout_s,
    )
    response.raise_for_status()
    content = response.json()["choices"][0]["message"]["content"].strip()
    return content, settings.llm_model


def answer_question(question: str) -> Answer:
    settings = get_settings()
    started = perf_counter()

    def elapsed() -> float:
        return round((perf_counter() - started) * 1000, 2)

    result = search(question, top_k=settings.top_k, mode="hybrid")
    top = result.top_relevance
    if not result.hits or top < settings.min_relevance:
        return Answer(REFUSAL_TEXT, "refusal", None, True, top_relevance=top, latency_ms=elapsed())

    contexts = _select_context(result.hits, settings.max_context_chars)

    llm_error: str | None = None
    if settings.llm_enabled:
        try:
            text, model = _llm_answer(question, contexts)
            if "INSUFFICIENT_CONTEXT" in text:
                return Answer(REFUSAL_TEXT, "refusal", model, True, top_relevance=top, latency_ms=elapsed())
            cited = sorted({int(n) for n in _CITATION_RE.findall(text) if 1 <= int(n) <= len(contexts)})
            used = cited or list(range(1, len(contexts) + 1))
            return Answer(
                text=text,
                mode="llm",
                model=model,
                refused=False,
                citations=[_citation(n, contexts[n - 1]) for n in used],
                top_relevance=top,
                latency_ms=elapsed(),
            )
        except Exception as exc:  # network/API failure: degrade gracefully to the local answer
            llm_error = f"{exc.__class__.__name__}: {str(exc)[:200]}"
            logger.warning("LLM request failed, using extractive answer: %s", llm_error)

    extracted = _extractive_answer(question, contexts)
    if extracted is None:
        return Answer(REFUSAL_TEXT, "refusal", None, True, top_relevance=top, latency_ms=elapsed(), llm_error=llm_error)
    text, used, partial = extracted
    return Answer(
        text=text,
        mode="extractive",
        model=None,
        refused=False,
        citations=[_citation(n, contexts[n - 1]) for n in used],
        top_relevance=top,
        latency_ms=elapsed(),
        llm_error=llm_error,
        partial=partial,
    )
