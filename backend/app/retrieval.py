"""Hybrid retrieval: BM25 keyword ranking + dense vector ranking, fused with Reciprocal Rank Fusion,
then reranked by a relevance scorer (lexical coverage by default, cross-encoder when configured).

The in-memory index is rebuilt only when the database content changes (cheap signature check).
"""

from __future__ import annotations

import logging
import math
import threading
from collections import Counter, defaultdict
from dataclasses import dataclass
from functools import lru_cache
from time import perf_counter
from typing import Protocol

import numpy as np

from . import db
from .config import get_settings
from .embeddings import Embedder, get_embedder
from .text_processing import analyze, bigrams

logger = logging.getLogger(__name__)

SEARCH_MODES = ("hybrid", "keyword", "semantic")


# ---------------------------------------------------------------------------
# BM25
# ---------------------------------------------------------------------------
class BM25:
    def __init__(self, documents: list[list[str]], k1: float = 1.5, b: float = 0.75) -> None:
        self.k1 = k1
        self.b = b
        self.n = len(documents)
        self.doc_len = np.array([len(tokens) for tokens in documents], dtype=np.float64)
        self.avgdl = float(self.doc_len.mean()) if self.n else 0.0
        self.postings: dict[str, list[tuple[int, int]]] = defaultdict(list)
        for index, tokens in enumerate(documents):
            for term, freq in Counter(tokens).items():
                self.postings[term].append((index, freq))
        self.idf = {
            term: math.log(1 + (self.n - len(plist) + 0.5) / (len(plist) + 0.5))
            for term, plist in self.postings.items()
        }

    def scores(self, query_terms: list[str]) -> np.ndarray:
        scores = np.zeros(self.n, dtype=np.float64)
        if self.n == 0 or self.avgdl == 0:
            return scores
        for term in set(query_terms):
            plist = self.postings.get(term)
            if not plist:
                continue
            idf = self.idf[term]
            for index, freq in plist:
                norm = freq + self.k1 * (1 - self.b + self.b * self.doc_len[index] / self.avgdl)
                scores[index] += idf * freq * (self.k1 + 1) / norm
        return scores


# ---------------------------------------------------------------------------
# Index snapshot
# ---------------------------------------------------------------------------
@dataclass(frozen=True)
class ChunkRecord:
    chunk_id: int
    document_id: str
    filename: str
    page: int | None
    chunk_index: int
    text: str
    terms: tuple[str, ...]
    term_set: frozenset[str]
    bigram_set: frozenset[str]


@dataclass
class IndexSnapshot:
    records: list[ChunkRecord]
    matrix: np.ndarray
    has_vectors: np.ndarray
    bm25: BM25
    embedder_name: str


def _build_snapshot(conn, embedder: Embedder) -> IndexSnapshot:
    rows = conn.execute(
        """
        SELECT c.id AS chunk_id, c.document_id, d.filename, c.page, c.chunk_index, c.text, v.vector
        FROM chunks c
        JOIN documents d ON d.id = c.document_id AND d.status = 'ready'
        LEFT JOIN chunk_vectors v ON v.chunk_id = c.id AND v.model = ?
        ORDER BY c.id
        """,
        (embedder.name,),
    ).fetchall()

    records: list[ChunkRecord] = []
    matrix = np.zeros((len(rows), embedder.dim), dtype=np.float32)
    has_vectors = np.zeros(len(rows), dtype=bool)
    for position, row in enumerate(rows):
        terms = analyze(row["text"])
        records.append(
            ChunkRecord(
                chunk_id=row["chunk_id"],
                document_id=row["document_id"],
                filename=row["filename"],
                page=row["page"],
                chunk_index=row["chunk_index"],
                text=row["text"],
                terms=tuple(terms),
                term_set=frozenset(terms),
                bigram_set=frozenset(bigrams(terms)),
            )
        )
        if row["vector"] is not None:
            vector = np.frombuffer(row["vector"], dtype=np.float32)
            if vector.shape[0] == embedder.dim:
                matrix[position] = vector
                has_vectors[position] = True
    return IndexSnapshot(
        records=records,
        matrix=matrix,
        has_vectors=has_vectors,
        bm25=BM25([list(record.terms) for record in records]),
        embedder_name=embedder.name,
    )


_snapshot_lock = threading.Lock()
_snapshot: IndexSnapshot | None = None
_snapshot_key: tuple | None = None


def get_snapshot() -> IndexSnapshot:
    global _snapshot, _snapshot_key
    embedder = get_embedder()
    with db.transaction() as conn:
        stats = conn.execute(
            """
            SELECT
              (SELECT COUNT(*) FROM chunks) AS chunks,
              (SELECT COALESCE(MAX(id), 0) FROM chunks) AS max_id,
              (SELECT COUNT(*) FROM documents WHERE status = 'ready') AS ready_docs,
              (SELECT COUNT(*) FROM chunk_vectors WHERE model = ?) AS vectors
            """,
            (embedder.name,),
        ).fetchone()
        key = (embedder.name, stats["chunks"], stats["max_id"], stats["ready_docs"], stats["vectors"])
        with _snapshot_lock:
            if _snapshot is None or _snapshot_key != key:
                _snapshot = _build_snapshot(conn, embedder)
                _snapshot_key = key
            return _snapshot


def invalidate_snapshot() -> None:
    global _snapshot, _snapshot_key
    with _snapshot_lock:
        _snapshot = None
        _snapshot_key = None


# ---------------------------------------------------------------------------
# Rerankers
# ---------------------------------------------------------------------------
class Reranker(Protocol):
    name: str
    fallback_reason: str | None

    def score(self, query: str, query_terms: list[str], records: list[ChunkRecord]) -> list[float]: ...


class LexicalReranker:
    """Relevance = 0.75 * share of query terms present + 0.25 * share of query bigrams present."""

    name = "lexical-coverage"
    fallback_reason: str | None = None

    def score(self, query: str, query_terms: list[str], records: list[ChunkRecord]) -> list[float]:
        query_set = set(query_terms)
        query_bigrams = set(bigrams(query_terms))
        scores: list[float] = []
        for record in records:
            coverage = len(query_set & record.term_set) / len(query_set) if query_set else 0.0
            pair_overlap = len(query_bigrams & record.bigram_set) / len(query_bigrams) if query_bigrams else 0.0
            scores.append(0.75 * coverage + 0.25 * pair_overlap)
        return scores


class CrossEncoderReranker:
    def __init__(self, model_name: str) -> None:
        from sentence_transformers import CrossEncoder  # lazy: optional dependency

        self.model = CrossEncoder(model_name, device="cpu")
        self.name = model_name
        self.fallback_reason = None

    def score(self, query: str, query_terms: list[str], records: list[ChunkRecord]) -> list[float]:
        if not records:
            return []
        raw = self.model.predict([(query, record.text) for record in records])
        return [1.0 / (1.0 + math.exp(-float(value))) for value in raw]


@lru_cache(maxsize=1)
def get_reranker() -> Reranker:
    settings = get_settings()
    if settings.reranker_backend == "cross-encoder":
        try:
            return CrossEncoderReranker(settings.reranker_model)
        except Exception as exc:
            reason = f"cross-encoder unavailable ({exc.__class__.__name__}: {exc})"
            logger.warning("%s; falling back to lexical reranking", reason)
            fallback = LexicalReranker()
            fallback.fallback_reason = reason
            return fallback
    return LexicalReranker()


# ---------------------------------------------------------------------------
# Search
# ---------------------------------------------------------------------------
@dataclass(frozen=True)
class SearchHit:
    rank: int
    chunk_id: int
    document_id: str
    filename: str
    page: int | None
    chunk_index: int
    text: str
    relevance: float
    bm25: float
    dense: float
    rrf: float


@dataclass(frozen=True)
class SearchResult:
    query: str
    mode: str
    hits: list[SearchHit]
    latency_ms: float
    embedder: str
    reranker: str
    candidates: int

    @property
    def top_relevance(self) -> float:
        return self.hits[0].relevance if self.hits else 0.0


def _top_positive(scores: np.ndarray, limit: int) -> list[int]:
    order = np.argsort(-scores, kind="stable")
    selected: list[int] = []
    for index in order:
        if scores[index] <= 0 or len(selected) >= limit:
            break
        selected.append(int(index))
    return selected


def search(query: str, top_k: int, mode: str = "hybrid") -> SearchResult:
    if mode not in SEARCH_MODES:
        raise ValueError(f"mode must be one of {SEARCH_MODES}")
    settings = get_settings()
    started = perf_counter()
    embedder = get_embedder()
    reranker = get_reranker()

    def finish(hits: list[SearchHit], candidates: int) -> SearchResult:
        return SearchResult(
            query=query,
            mode=mode,
            hits=hits,
            latency_ms=round((perf_counter() - started) * 1000, 2),
            embedder=embedder.name,
            reranker=reranker.name,
            candidates=candidates,
        )

    snapshot = get_snapshot()
    query_terms = analyze(query)
    if not snapshot.records or not query_terms:
        return finish([], 0)

    bm25_scores = snapshot.bm25.scores(query_terms)
    dense_scores = np.zeros(len(snapshot.records), dtype=np.float64)
    if mode in ("hybrid", "semantic") and snapshot.has_vectors.any():
        query_vector = embedder.embed([query])[0]
        dense_scores = (snapshot.matrix @ query_vector).astype(np.float64)
        dense_scores[~snapshot.has_vectors] = 0.0

    pool = settings.candidate_pool
    rankings: list[list[int]] = []
    if mode in ("hybrid", "keyword"):
        rankings.append(_top_positive(bm25_scores, pool))
    if mode in ("hybrid", "semantic"):
        rankings.append(_top_positive(dense_scores, pool))

    rrf: dict[int, float] = defaultdict(float)
    for ranking in rankings:
        for position, index in enumerate(ranking, start=1):
            rrf[index] += 1.0 / (settings.rrf_k + position)
    if not rrf:
        return finish([], 0)

    candidate_ids = sorted(rrf, key=lambda index: rrf[index], reverse=True)[:pool]
    relevance = reranker.score(query, query_terms, [snapshot.records[i] for i in candidate_ids])
    ordered = sorted(
        range(len(candidate_ids)),
        key=lambda j: (relevance[j], rrf[candidate_ids[j]]),
        reverse=True,
    )[:top_k]

    hits: list[SearchHit] = []
    for rank, j in enumerate(ordered, start=1):
        index = candidate_ids[j]
        record = snapshot.records[index]
        hits.append(
            SearchHit(
                rank=rank,
                chunk_id=record.chunk_id,
                document_id=record.document_id,
                filename=record.filename,
                page=record.page,
                chunk_index=record.chunk_index,
                text=record.text,
                relevance=round(float(relevance[j]), 4),
                bm25=round(float(bm25_scores[index]), 4),
                dense=round(float(dense_scores[index]), 4),
                rrf=round(rrf[index], 6),
            )
        )
    return finish(hits, len(candidate_ids))


def reset_retrieval_caches() -> None:
    """Clear cached settings, embedders, rerankers and the index (used by tests and reconfiguration)."""
    from .config import get_settings as _settings

    get_embedder.cache_clear()
    get_reranker.cache_clear()
    _settings.cache_clear()
    invalidate_snapshot()
