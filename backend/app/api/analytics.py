from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from .. import analytics
from ..evaluation import list_runs

router = APIRouter(tags=["analytics"])


@router.get("/stats")
def dashboard_stats() -> dict:
    """Dashboard payload: headline numbers, a 14-day query series and the latest evaluation run."""
    runs = list_runs(limit=1)
    return {
        "overview": analytics.build_overview(),
        "daily": analytics.build_daily(14),
        "recent_documents": analytics.list_jobs(limit=5),
        "latest_evaluation": runs[0] if runs else None,
    }


@router.get("/analytics")
def analytics_report(days: int = Query(default=30, ge=1, le=365)) -> dict:
    return {
        "overview": analytics.build_overview(),
        "daily": analytics.build_daily(days),
        "breakdowns": analytics.build_breakdowns(),
    }


@router.get("/jobs")
def jobs_list(limit: int = Query(default=50, ge=1, le=500)) -> dict:
    return {"jobs": analytics.list_jobs(limit=limit)}


@router.get("/jobs/{job_id}")
def job_detail(job_id: str) -> dict:
    job = analytics.get_job(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@router.get("/logs")
def processing_logs(
    limit: int = Query(default=200, ge=1, le=1000),
    level: str | None = Query(default=None, pattern="^(debug|info|warning|error)$"),
) -> dict:
    return {"logs": analytics.list_logs(limit=limit, level=level)}
