"""Background job execution. Documents are processed on a bounded worker pool, never on the request thread."""

from __future__ import annotations

import logging
import uuid
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache

from . import db
from .config import get_settings
from .db import utcnow
from .ingestion import process_document
from .logs import log_event, update_job

logger = logging.getLogger(__name__)


@lru_cache(maxsize=1)
def _executor() -> ThreadPoolExecutor:
    return ThreadPoolExecutor(max_workers=get_settings().job_workers, thread_name_prefix="rag-worker")


def _run_safely(document_id: str, job_id: str) -> None:
    try:
        process_document(document_id, job_id)
    except Exception as exc:  # last-resort guard: a worker crash must not go unrecorded
        logger.exception("Job %s crashed", job_id)
        try:
            update_job(job_id, status="failed", error=f"Worker crashed: {exc}", finished_at=utcnow())
            log_event("error", f"Worker crashed: {exc}", job_id=job_id, document_id=document_id)
        except Exception:
            logger.exception("Could not record crash for job %s", job_id)


def submit_document_job(document_id: str) -> str:
    job_id = uuid.uuid4().hex
    with db.transaction() as conn:
        conn.execute(
            "INSERT INTO jobs (id, document_id, kind, status, progress, created_at) "
            "VALUES (?, ?, 'process_document', 'queued', 0, ?)",
            (job_id, document_id, utcnow()),
        )
    log_event("info", "Job queued", job_id=job_id, document_id=document_id)
    _executor().submit(_run_safely, document_id, job_id)
    return job_id


def recover_unfinished_jobs() -> int:
    """On startup, requeue documents that were queued or mid-processing when the server stopped."""
    with db.transaction() as conn:
        pending = [row["id"] for row in conn.execute(
            "SELECT id FROM documents WHERE status IN ('queued', 'processing') ORDER BY created_at"
        ).fetchall()]
        conn.execute(
            "UPDATE jobs SET status = 'failed', error = 'Interrupted by server restart', finished_at = ? "
            "WHERE status IN ('queued', 'running')",
            (utcnow(),),
        )
        conn.execute(
            "UPDATE documents SET status = 'queued', updated_at = ? WHERE status IN ('queued', 'processing')",
            (utcnow(),),
        )
    for document_id in pending:
        submit_document_job(document_id)
    if pending:
        logger.info("Requeued %d unfinished document(s) after restart", len(pending))
    return len(pending)
