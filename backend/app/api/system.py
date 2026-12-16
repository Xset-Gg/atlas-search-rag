from __future__ import annotations

from fastapi import APIRouter

from .. import db
from ..config import get_settings
from ..embeddings import get_embedder
from ..retrieval import get_reranker

router = APIRouter(tags=["system"])


@router.get("/health")
def health() -> dict:
    settings = get_settings()
    embedder = get_embedder()
    reranker = get_reranker()
    with db.transaction() as conn:
        conn.execute("SELECT 1").fetchone()  # verifies database connectivity
    return {
        "status": "ok",
        "version": settings.version,
        "database": "sqlite",
        "embedding": {
            "requested": settings.embedding_backend,
            "active": embedder.name,
            "dim": embedder.dim,
            "fallback_reason": embedder.fallback_reason,
        },
        "reranker": {
            "requested": settings.reranker_backend,
            "active": reranker.name,
            "fallback_reason": reranker.fallback_reason,
        },
        "answer_modes": {
            "extractive": True,
            "llm": settings.llm_enabled,
            "llm_model": settings.llm_model if settings.llm_enabled else None,
        },
        "limits": {
            "max_upload_mb": settings.max_upload_mb,
            "allowed_extensions": list(settings.allowed_extensions),
            "min_relevance": settings.min_relevance,
            "top_k": settings.top_k,
        },
    }
