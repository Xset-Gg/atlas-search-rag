from __future__ import annotations

from fastapi import APIRouter

from ..analytics import record_query
from ..retrieval import search
from ..schemas import SearchRequest
from ..config import get_settings

router = APIRouter(tags=["search"])


@router.post("/search")
def hybrid_search(body: SearchRequest) -> dict:
    settings = get_settings()
    result = search(body.query, top_k=body.top_k, mode=body.mode)
    refused = not result.hits or result.top_relevance < settings.min_relevance
    record_query(
        query=body.query,
        endpoint="search",
        mode=body.mode,
        result_count=len(result.hits),
        top_relevance=result.top_relevance,
        refused=refused,
        latency_ms=result.latency_ms,
    )
    return {
        "query": body.query,
        "mode": body.mode,
        "refused": refused,
        "min_relevance": settings.min_relevance,
        "latency_ms": result.latency_ms,
        "candidates": result.candidates,
        "embedder": result.embedder,
        "reranker": result.reranker,
        "results": [
            {
                "rank": hit.rank,
                "chunk_id": hit.chunk_id,
                "document_id": hit.document_id,
                "filename": hit.filename,
                "page": hit.page,
                "chunk_index": hit.chunk_index,
                "snippet": hit.text if len(hit.text) <= 400 else hit.text[:399].rstrip() + "…",
                "scores": {
                    "relevance": hit.relevance,
                    "bm25": hit.bm25,
                    "dense": hit.dense,
                    "rrf": hit.rrf,
                },
            }
            for hit in result.hits
        ],
    }
