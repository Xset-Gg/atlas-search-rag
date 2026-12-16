"""Document parsing, text cleaning, analysis (tokenisation) and chunking."""

from __future__ import annotations

import csv
import io
import re
import unicodedata
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path


class ParseError(Exception):
    """A document cannot be read or contains no usable text."""


@dataclass(frozen=True)
class Section:
    text: str
    page: int | None = None


@dataclass(frozen=True)
class Chunk:
    chunk_index: int
    text: str
    page: int | None
    word_count: int


STOPWORDS = frozenset(
    """a an and are as at be been but by can could did do does for from had has have
    how i if in into is it its of on or our over so such than that the their them then
    there these they this to was we were what when where which while who why will with
    would you your about also not no""".split()
)

CSV_ROWS_PER_SECTION = 25

_TOKEN_RE = re.compile(r"\w+")
_CONTROL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_SENTENCE_RE = re.compile(r"(?<=[.!?])\s+|\n+")
_HYPHEN_BREAK_RE = re.compile(r"(\w)-\n(\w)")
# A line break inside a sentence (PDF hard wrap): previous line has no terminal punctuation and the
# next line continues in lower case. Headings and table rows are left untouched.
_SOFT_WRAP_RE = re.compile(r"([^\n.!?:;])\n(?=[a-z])")
_SPACES_RE = re.compile(r"[ \t ]+")
_BLANK_LINES_RE = re.compile(r"\n{3,}")


# ---------------------------------------------------------------------------
# Analysis
# ---------------------------------------------------------------------------
def stem(token: str) -> str:
    """Very light suffix stripping, applied identically to documents and queries."""
    if token.endswith("ies") and len(token) > 4:
        return token[:-3] + "y"  # policies -> policy
    if token.endswith("ly") and len(token) >= 6:
        return token[:-2]  # remotely -> remote
    for suffix in ("ing", "ed", "s"):
        if token.endswith(suffix) and not token.endswith("ss") and len(token) - len(suffix) >= 3:
            return token[: -len(suffix)]
    return token


def analyze(text: str) -> list[str]:
    """Lower-case, tokenise, drop stopwords and stem."""
    return [stem(raw) for raw in _TOKEN_RE.findall(text.lower()) if raw not in STOPWORDS]


def bigrams(terms: list[str]) -> list[str]:
    return [f"{left} {right}" for left, right in zip(terms, terms[1:])]


def split_sentences(text: str) -> list[str]:
    return [part.strip() for part in _SENTENCE_RE.split(text) if part and part.strip()]


# ---------------------------------------------------------------------------
# Cleaning
# ---------------------------------------------------------------------------
def clean_text(raw: str) -> str:
    text = unicodedata.normalize("NFC", raw)
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = _CONTROL_RE.sub(" ", text)
    text = text.replace("­", "")  # soft hyphens
    text = _HYPHEN_BREAK_RE.sub(r"\1\2", text)  # re-join words broken across lines
    text = _SOFT_WRAP_RE.sub(r"\1 ", text)  # re-join sentences broken by PDF line wrapping
    text = _SPACES_RE.sub(" ", text)
    text = "\n".join(line.strip() for line in text.split("\n"))
    text = _BLANK_LINES_RE.sub("\n\n", text)
    return text.strip()


def decode_bytes(data: bytes) -> str:
    for encoding in ("utf-8-sig", "cp1252"):
        try:
            return data.decode(encoding)
        except UnicodeDecodeError:
            continue
    return data.decode("latin-1")


# ---------------------------------------------------------------------------
# Parsers
# ---------------------------------------------------------------------------
def _parse_pdf(path: Path) -> list[Section]:
    from pypdf import PdfReader

    reader = PdfReader(str(path))
    if reader.is_encrypted:
        try:
            reader.decrypt("")
        except Exception as exc:
            raise ParseError("Password-protected PDFs are not supported") from exc
    sections: list[Section] = []
    for number, page in enumerate(reader.pages, start=1):
        try:
            text = clean_text(page.extract_text() or "")
        except Exception:
            text = ""
        if text:
            sections.append(Section(text=text, page=number))
    return sections


def _parse_docx(path: Path) -> list[Section]:
    from docx import Document

    document = Document(str(path))
    parts = [paragraph.text for paragraph in document.paragraphs if paragraph.text.strip()]
    for table in document.tables:
        for row in table.rows:
            cells: list[str] = []
            for cell in row.cells:
                value = cell.text.strip()
                if value and (not cells or cells[-1] != value):
                    cells.append(value)
            if cells:
                parts.append(" | ".join(cells))
    text = clean_text("\n".join(parts))
    return [Section(text=text)] if text else []


def _parse_txt(path: Path) -> list[Section]:
    text = clean_text(decode_bytes(path.read_bytes()))
    return [Section(text=text)] if text else []


def _parse_csv(path: Path) -> list[Section]:
    text = decode_bytes(path.read_bytes())
    rows = [row for row in csv.reader(io.StringIO(text)) if any(cell.strip() for cell in row)]
    if len(rows) < 2:
        return []
    header = [name.strip() or f"column {index + 1}" for index, name in enumerate(rows[0])]
    records: list[str] = []
    for number, row in enumerate(rows[1:], start=1):
        pairs = [f"{name}: {value.strip()}" for name, value in zip(header, row) if value.strip()]
        if pairs:
            records.append(f"Row {number}: " + "; ".join(pairs))
    sections: list[Section] = []
    for start in range(0, len(records), CSV_ROWS_PER_SECTION):
        block = "\n".join(records[start : start + CSV_ROWS_PER_SECTION])
        sections.append(Section(text=clean_text(block)))
    return sections


PARSERS: dict[str, Callable[[Path], list[Section]]] = {
    "pdf": _parse_pdf,
    "docx": _parse_docx,
    "txt": _parse_txt,
    "csv": _parse_csv,
}


def parse_file(path: Path, file_type: str) -> list[Section]:
    parser = PARSERS.get(file_type)
    if parser is None:
        raise ParseError(f"Unsupported file type: {file_type}")
    if not path.exists():
        raise ParseError("The stored file is missing from disk")
    try:
        sections = parser(path)
    except ParseError:
        raise
    except Exception as exc:
        raise ParseError(f"Could not read {file_type.upper()} file: {exc}") from exc
    return [section for section in sections if section.text.strip()]


# ---------------------------------------------------------------------------
# Chunking
# ---------------------------------------------------------------------------
def _sentence_units(text: str) -> list[tuple[str, str]]:
    """Split text into (sentence, separator-after) pairs so line structure survives chunking."""
    units: list[tuple[str, str]] = []
    position = 0
    for match in _SENTENCE_RE.finditer(text):
        segment = text[position : match.start()].strip()
        if segment:
            units.append((segment, "\n" if "\n" in match.group() else " "))
        position = match.end()
    tail = text[position:].strip()
    if tail:
        units.append((tail, " "))
    return units


def _join_units(units: list[tuple[str, str]]) -> str:
    parts = []
    for index, (sentence, separator) in enumerate(units):
        parts.append(sentence)
        if index < len(units) - 1:
            parts.append(separator)
    return "".join(parts).strip()


def chunk_sections(sections: list[Section], max_words: int = 160, overlap_words: int = 30) -> list[Chunk]:
    """Sentence-aware chunking with word overlap. Line breaks (table rows, headings) are preserved
    and page numbers are kept per chunk."""
    if max_words <= 0:
        raise ValueError("max_words must be positive")
    if not 0 <= overlap_words < max_words:
        raise ValueError("overlap_words must be >= 0 and smaller than max_words")

    chunks: list[Chunk] = []

    def emit(page: int | None, units: list[tuple[str, str]]) -> None:
        text = _join_units(units)
        words = len(text.split())
        if words >= 3:
            chunks.append(Chunk(chunk_index=len(chunks), text=text, page=page, word_count=words))

    for section in sections:
        units: list[tuple[str, str]] = []
        for sentence, separator in _sentence_units(section.text):
            words = sentence.split()
            if len(words) <= max_words:
                units.append((" ".join(words), separator))
            else:  # hard-split very long sentences so no chunk exceeds the budget
                pieces = [" ".join(words[start : start + max_words]) for start in range(0, len(words), max_words)]
                units.extend((piece, " ") for piece in pieces[:-1])
                units.append((pieces[-1], separator))

        current: list[tuple[str, str]] = []
        current_words = 0
        for unit in units:
            unit_words = len(unit[0].split())
            if current and current_words + unit_words > max_words:
                emit(section.page, current)
                carry: list[tuple[str, str]] = []
                carry_words = 0
                for previous in reversed(current):
                    previous_words = len(previous[0].split())
                    if carry_words + previous_words > overlap_words:
                        break
                    carry.insert(0, previous)
                    carry_words += previous_words
                current, current_words = carry, carry_words
            current.append(unit)
            current_words += unit_words
        if current:
            emit(section.page, current)
    return chunks
