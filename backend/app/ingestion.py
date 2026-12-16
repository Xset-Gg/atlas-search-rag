"""Background document pipeline: parse -> clean -> chunk -> embed -> store, with progress and logs."""

from __future__ import annotations

import logging
from pathlib import Path
from time import perf_counter

from . import db
from .config import get_settings
from .db import utcnow
from .embeddings import get_embedder
from .logs import log_event, update_job
from .retrieval import invalidate_snapshot
from .text_processing import ParseError, chunk_sections, parse_file

logger = logging.getLogger(__name__)


class DocumentRemovedError(Exception):
    """The document was deleted while it was being processed."""


def _set_document_status(document_id: str, status: str, error: str | None = None) -> None:
    with db.transaction() as conn:
        conn.execute(
            "UPDATE documents SET status = ?, error = ?, updated_at = ? WHERE id = ?",
            (status, error, utcnow(), document_id),
        )


def _store(document_id: str, chunks, vectors, model: str, page_count: int, word_count: int) -> None:
    dim = int(vectors.shape[1]) if len(vectors) else 0
    with db.transaction() as conn:
        exists = conn.execute("SELECT 1 FROM documents WHERE id = ?", (document_id,)).fetchone()
        if exists is None:
            raise DocumentRemovedError(document_id)
        conn.execute("DELETE FROM chunks WHERE document_id = ?", (document_id,))
        for chunk, vector in zip(chunks, vectors):
            cursor = conn.execute(
                "INSERT INTO chunks (document_id, chunk_index, page, text, word_count) VALUES (?, ?, ?, ?, ?)",
                (document_id, chunk.chunk_index, chunk.page, chunk.text, chunk.word_count),
            )
            conn.execute(
                "INSERT INTO chunk_vectors (chunk_id, model, dim, vector) VALUES (?, ?, ?, ?)",
                (cursor.lastrowid, model, dim, vector.astype("float32").tobytes()),
            )
        conn.execute(
            """
            UPDATE documents
            SET status = 'ready', error = NULL, chunk_count = ?, page_count = ?, word_count = ?, updated_at = ?
            WHERE id = ?
            """,
            (len(chunks), page_count, word_count, utcnow(), document_id),
        )
    invalidate_snapshot()


def process_document(document_id: str, job_id: str) -> None:
    started = perf_counter()
    with db.transaction() as conn:
        document = conn.execute("SELECT * FROM documents WHERE id = ?", (document_id,)).fetchone()
    if document is None:
        update_job(job_id, status="failed", error="Document was deleted before processing", finished_at=utcnow())
        log_event("warning", "Skipped processing: the document no longer exists", job_id=job_id, document_id=document_id)
        return

    settings = get_settings()
    update_job(job_id, status="running", started_at=utcnow(), progress=5)
    _set_document_status(document_id, "processing")
    filename = document["filename"]
    log_event(
        "info",
        f"Processing '{filename}' ({document['file_type'].upper()}, {document['size_bytes']} bytes)",
        job_id=job_id,
        document_id=document_id,
    )

    try:
        sections = parse_file(Path(document["stored_path"]), document["file_type"])
        update_job(job_id, progress=25)
        pages = len({section.page for section in sections if section.page is not None})
        log_event("info", f"Parsed {len(sections)} text section(s) ({pages} page(s) with text)", job_id=job_id, document_id=document_id)
        if not sections:
            raise ParseError("No extractable text found (the file may be empty or scanned images)")

        chunks = chunk_sections(sections, max_words=settings.chunk_words, overlap_words=settings.chunk_overlap_words)
        if not chunks:
            raise ParseError("The document text was too short to produce any chunks")
        log_event(
            "info",
            f"Created {len(chunks)} chunk(s) (target {settings.chunk_words} words, overlap {settings.chunk_overlap_words})",
            job_id=job_id,
            document_id=document_id,
        )
        update_job(job_id, progress=50)

        embedder = get_embedder()
        vectors = embedder.embed([chunk.text for chunk in chunks])
        if embedder.fallback_reason:
            log_event("warning", f"Embedding fallback active: {embedder.fallback_reason}", job_id=job_id, document_id=document_id)
        log_event("info", f"Generated {len(chunks)} embedding(s) with {embedder.name}", job_id=job_id, document_id=document_id)
        update_job(job_id, progress=80)

        word_count = sum(chunk.word_count for chunk in chunks)
        _store(document_id, chunks, vectors, embedder.name, pages, word_count)
    except DocumentRemovedError:
        update_job(job_id, status="failed", error="Document was deleted during processing", finished_at=utcnow())
        log_event("warning", "Document was deleted during processing; results discarded", job_id=job_id, document_id=document_id)
        return
    except ParseError as exc:
        _fail(document_id, job_id, str(exc), started)
        return
    except Exception as exc:
        logger.exception("Unexpected failure while processing %s", document_id)
        _fail(document_id, job_id, f"Unexpected error: {exc}", started)
        return

    duration_ms = int((perf_counter() - started) * 1000)
    update_job(job_id, status="succeeded", progress=100, finished_at=utcnow(), duration_ms=duration_ms)
    log_event(
        "info",
        f"Ready: '{filename}' indexed in {duration_ms} ms",
        job_id=job_id,
        document_id=document_id,
    )


def _fail(document_id: str, job_id: str, message: str, started: float) -> None:
    try:
        _set_document_status(document_id, "failed", message)
    except Exception:  # the document may have been deleted concurrently
        logger.warning("Could not mark document %s as failed", document_id)
    duration_ms = int((perf_counter() - started) * 1000)
    update_job(job_id, status="failed", error=message, finished_at=utcnow(), duration_ms=duration_ms)
    log_event("error", f"Processing failed: {message}", job_id=job_id, document_id=document_id)
