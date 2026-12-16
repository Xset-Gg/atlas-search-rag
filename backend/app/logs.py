"""Persistent processing logs and job status updates."""

from __future__ import annotations

import logging

from . import db

logger = logging.getLogger("rag.processing")

_LEVELS = {"debug", "info", "warning", "error"}
_JOB_FIELDS = {"status", "progress", "error", "started_at", "finished_at", "duration_ms"}


def log_event(
    level: str,
    message: str,
    *,
    job_id: str | None = None,
    document_id: str | None = None,
) -> None:
    """Write a processing log row and mirror it to the console. Never raises."""
    level = level.lower() if level.lower() in _LEVELS else "info"
    logger.log(getattr(logging, level.upper()), "[%s] %s", job_id or "-", message)
    try:
        with db.transaction() as conn:
            conn.execute(
                "INSERT INTO processing_logs (job_id, document_id, level, message, created_at) "
                "VALUES (?, ?, ?, ?, ?)",
                (job_id, document_id, level, message[:2000], db.utcnow()),
            )
    except Exception:  # logging must never break a processing job
        logger.exception("Failed to persist processing log")


def update_job(job_id: str, **fields: object) -> None:
    unknown = set(fields) - _JOB_FIELDS
    if unknown:
        raise ValueError(f"Unsupported job fields: {sorted(unknown)}")
    if not fields:
        return
    assignments = ", ".join(f"{name} = ?" for name in fields)
    with db.transaction() as conn:
        conn.execute(f"UPDATE jobs SET {assignments} WHERE id = ?", (*fields.values(), job_id))
