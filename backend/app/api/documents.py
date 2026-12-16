from __future__ import annotations

from fastapi import APIRouter, File, HTTPException, Query, UploadFile
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from .. import db
from ..analytics import list_jobs
from ..documents import (
    MAX_FILES_PER_REQUEST,
    UploadRejected,
    delete_document,
    get_document,
    list_documents,
    preview_document,
    store_upload,
)

router = APIRouter(prefix="/documents", tags=["documents"])


@router.get("")
def get_documents() -> dict:
    return {"documents": list_documents()}


@router.post("", status_code=202)
async def upload_documents(files: list[UploadFile] = File(...)):
    if not files:
        raise HTTPException(status_code=400, detail="No files were provided")
    if len(files) > MAX_FILES_PER_REQUEST:
        raise HTTPException(status_code=400, detail=f"Upload at most {MAX_FILES_PER_REQUEST} files per request")

    accepted: list[dict] = []
    rejected: list[dict] = []
    for upload in files:
        try:
            accepted.append(await run_in_threadpool(store_upload, upload))
        except UploadRejected as exc:
            rejected.append({"filename": upload.filename or "unnamed", "reason": str(exc)})
        finally:
            await upload.close()

    body = {"accepted": accepted, "rejected": rejected}
    if not accepted:
        return JSONResponse(status_code=422, content=body)
    return JSONResponse(status_code=202, content=body)


@router.get("/{document_id}")
def get_document_detail(document_id: str) -> dict:
    document = get_document(document_id)
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found")
    with db.transaction() as conn:
        jobs = conn.execute(
            "SELECT id, status, progress, error, created_at, finished_at, duration_ms FROM jobs "
            "WHERE document_id = ? ORDER BY created_at DESC",
            (document_id,),
        ).fetchall()
    return {"document": document, "jobs": [dict(job) for job in jobs]}


@router.get("/{document_id}/preview")
def get_document_preview(document_id: str, limit: int = Query(default=200, ge=1, le=1000)) -> dict:
    result = preview_document(document_id, limit)
    if result is None:
        raise HTTPException(status_code=404, detail="Document not found")
    return result


@router.delete("/{document_id}")
def remove_document(document_id: str) -> dict:
    result = delete_document(document_id)
    if result is None:
        raise HTTPException(status_code=404, detail="Document not found")
    return result
