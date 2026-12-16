"""Analytics computed directly from the database. Nothing here is synthetic or cached."""

from __future__ import annotations

import uuid
from datetime import datetime, time, timedelta, timezone

from . import db
from .db import utcnow


def record_query(*, query: str, endpoint: str, mode: str, result_count: int, top_relevance: float,
                 refused: bool, latency_ms: float) -> None:
    try:
        with db.transaction() as conn:
            conn.execute(
                """
                INSERT INTO query_logs (query, endpoint, mode, result_count, top_relevance, refused, latency_ms, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (query[:1000], endpoint, mode, result_count, round(top_relevance, 4), int(refused), latency_ms, utcnow()),
            )
    except Exception:  # analytics must never break a user request
        import logging

        logging.getLogger(__name__).exception("Failed to record query analytics")


def _percentile(sorted_values: list[float], fraction: float) -> float | None:
    if not sorted_values:
        return None
    index = min(len(sorted_values) - 1, int(round(fraction * (len(sorted_values) - 1))))
    return round(sorted_values[index], 2)


def build_overview() -> dict:
    with db.transaction() as conn:
        status_rows = conn.execute("SELECT status, COUNT(*) AS n FROM documents GROUP BY status").fetchall()
        doc_totals = conn.execute(
            "SELECT COUNT(*) AS documents, COALESCE(SUM(size_bytes), 0) AS bytes FROM documents"
        ).fetchone()
        chunk_totals = conn.execute(
            "SELECT COUNT(*) AS chunks, COALESCE(SUM(word_count), 0) AS words FROM chunks"
        ).fetchone()
        conversations = conn.execute(
            "SELECT (SELECT COUNT(*) FROM conversations) AS conversations, (SELECT COUNT(*) FROM messages) AS messages"
        ).fetchone()
        query_totals = conn.execute(
            """
            SELECT COUNT(*) AS total, COALESCE(SUM(refused), 0) AS refused, AVG(latency_ms) AS avg_latency,
                   AVG(CASE WHEN refused = 0 THEN top_relevance END) AS avg_relevance
            FROM query_logs
            """
        ).fetchone()
        latencies = [row["latency_ms"] for row in conn.execute(
            "SELECT latency_ms FROM query_logs ORDER BY latency_ms").fetchall()]
        processing_errors = conn.execute(
            "SELECT COUNT(*) AS n FROM processing_logs WHERE level = 'error'").fetchone()["n"]
        active_jobs = conn.execute(
            "SELECT COUNT(*) AS n FROM jobs WHERE status IN ('queued', 'running')").fetchone()["n"]

    statuses = {"queued": 0, "processing": 0, "ready": 0, "failed": 0}
    for row in status_rows:
        statuses[row["status"]] = row["n"]
    total = query_totals["total"] or 0
    refused = int(query_totals["refused"] or 0)
    return {
        "documents": {
            "total": doc_totals["documents"],
            "bytes": doc_totals["bytes"],
            **statuses,
        },
        "index": {"chunks": chunk_totals["chunks"], "words": chunk_totals["words"]},
        "conversations": conversations["conversations"],
        "messages": conversations["messages"],
        "queries": {
            "total": total,
            "refused": refused,
            "refusal_rate": round(refused / total, 4) if total else None,
            "avg_latency_ms": round(query_totals["avg_latency"], 2) if query_totals["avg_latency"] is not None else None,
            "p95_latency_ms": _percentile(latencies, 0.95),
            "avg_relevance": round(query_totals["avg_relevance"], 4) if query_totals["avg_relevance"] is not None else None,
        },
        "processing_errors": processing_errors,
        "active_jobs": active_jobs,
    }


def build_daily(days: int) -> list[dict]:
    """Per-day query volume over the last ``days`` UTC days, with real zeros for quiet days."""
    today = datetime.now(timezone.utc).date()
    start = today - timedelta(days=days - 1)
    cutoff = datetime.combine(start, time.min, tzinfo=timezone.utc).isoformat(timespec="seconds")
    with db.transaction() as conn:
        rows = conn.execute(
            """
            SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS queries, COALESCE(SUM(refused), 0) AS refused,
                   AVG(latency_ms) AS avg_latency
            FROM query_logs WHERE created_at >= ? GROUP BY day
            """,
            (cutoff,),
        ).fetchall()
    by_day = {row["day"]: row for row in rows}
    series = []
    for offset in range(days):
        day = (start + timedelta(days=offset)).isoformat()
        row = by_day.get(day)
        series.append({
            "date": day,
            "queries": row["queries"] if row else 0,
            "refused": int(row["refused"]) if row else 0,
            "avg_latency_ms": round(row["avg_latency"], 2) if row and row["avg_latency"] is not None else None,
        })
    return series


def build_breakdowns() -> dict:
    with db.transaction() as conn:
        by_type = conn.execute("SELECT file_type, COUNT(*) AS n, COALESCE(SUM(chunk_count), 0) AS chunks "
                               "FROM documents GROUP BY file_type ORDER BY n DESC").fetchall()
        top_docs = conn.execute(
            "SELECT id, filename, chunk_count, word_count FROM documents WHERE status = 'ready' "
            "ORDER BY chunk_count DESC, filename LIMIT 8").fetchall()
        top_queries = conn.execute(
            """
            SELECT MAX(query) AS query, COUNT(*) AS n, SUM(refused) AS refused
            FROM query_logs GROUP BY lower(query) ORDER BY n DESC, query LIMIT 6
            """
        ).fetchall()
        mode_split = conn.execute("SELECT mode, COUNT(*) AS n FROM query_logs GROUP BY mode").fetchall()
    return {
        "documents_by_type": [dict(row) for row in by_type],
        "top_documents": [dict(row) for row in top_docs],
        "top_queries": [dict(row) for row in top_queries],
        "query_modes": [dict(row) for row in mode_split],
    }


def list_jobs(limit: int = 50) -> list[dict]:
    with db.transaction() as conn:
        rows = conn.execute(
            """
            SELECT j.id, j.document_id, d.filename, j.kind, j.status, j.progress, j.error,
                   j.created_at, j.started_at, j.finished_at, j.duration_ms
            FROM jobs j LEFT JOIN documents d ON d.id = j.document_id
            ORDER BY j.created_at DESC LIMIT ?
            """,
            (limit,),
        ).fetchall()
    return [dict(row) for row in rows]


def get_job(job_id: str) -> dict | None:
    with db.transaction() as conn:
        row = conn.execute(
            """
            SELECT j.id, j.document_id, d.filename, j.kind, j.status, j.progress, j.error,
                   j.created_at, j.started_at, j.finished_at, j.duration_ms
            FROM jobs j LEFT JOIN documents d ON d.id = j.document_id WHERE j.id = ?
            """,
            (job_id,),
        ).fetchone()
    return dict(row) if row else None


def list_logs(limit: int = 200, level: str | None = None) -> list[dict]:
    query = "SELECT seq, job_id, document_id, level, message, created_at FROM processing_logs"
    params: list = []
    if level:
        query += " WHERE level = ?"
        params.append(level)
    query += " ORDER BY seq DESC LIMIT ?"
    params.append(limit)
    with db.transaction() as conn:
        return [dict(row) for row in conn.execute(query, params).fetchall()]


def new_id() -> str:
    return uuid.uuid4().hex
