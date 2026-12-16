"""Document intake: validated, size-limited, duplicate-checked storage followed by background processing."""

from __future__ import annotations

import logging
import os
import re
import sqlite3
import unicodedata
import uuid
import zipfile
from hashlib import sha256
from pathlib import Path

from . import db
from .config import get_settings
from .db import utcnow
from .jobs import submit_document_job
from .logs import log_event
from .retrieval import invalidate_snapshot

logger = logging.getLogger(__name__)

MAX_FILES_PER_REQUEST = 20
SIGNATURE_BYTES = 8192
_CHUNK = 1024 * 1024
_UNSAFE_CHARS = re.compile(r"[^\w .()\-]+")


class UploadRejected(Exception):
    """A file was refused. The message is shown to the user as-is."""


def sanitize_filename(name: str) -> str:
    base = Path(name.replace("\\", "/")).name  # drop any directory components
    base = unicodedata.normalize("NFC", base)
    cleaned = _UNSAFE_CHARS.sub("_", base).strip(" ._")
    if not cleaned:
        return "document"
    stem, extension = os.path.splitext(cleaned)
    return stem[:140] + extension[:10]


def _validate_signature(head: bytes, file_type: str, path: Path) -> None:
    if file_type == "pdf":
        if b"%PDF" not in head[:1024]:
            raise UploadRejected("The file does not look like a valid PDF")
    elif file_type == "docx":
        try:
            with zipfile.ZipFile(path) as archive:
                if "word/document.xml" not in archive.namelist():
                    raise UploadRejected("The file is not a valid Word (.docx) document")
        except zipfile.BadZipFile as exc:
            raise UploadRejected("The file is not a valid Word (.docx) document") from exc
    else:  # txt / csv are plain text: binary content is refused
        if b"\x00" in head:
            raise UploadRejected("Binary content detected; only plain-text files are accepted for .txt/.csv")


def find_duplicate(digest: str) -> sqlite3.Row | None:
    with db.transaction() as conn:
        return conn.execute("SELECT id, filename FROM documents WHERE sha256 = ?", (digest,)).fetchone()


def store_upload(upload) -> dict:
    """Stream an UploadFile to disk with a size cap, validate it, deduplicate it and enqueue processing."""
    settings = get_settings()
    original = sanitize_filename(upload.filename or "")
    file_type = Path(original).suffix.lower().lstrip(".")
    if file_type not in settings.allowed_extensions:
        allowed = ", ".join(f".{ext}" for ext in settings.allowed_extensions)
        raise UploadRejected(f"Unsupported file type '.{file_type or '?'}'. Allowed: {allowed}")

    document_id = uuid.uuid4().hex
    temp_path = settings.upload_dir / f"{document_id}.part"
    digest = sha256()
    size = 0
    head = b""
    try:
        with temp_path.open("wb") as target:
            while block := upload.file.read(_CHUNK):
                size += len(block)
                if size > settings.max_upload_bytes:
                    raise UploadRejected(f"File exceeds the {settings.max_upload_mb} MB limit")
                if len(head) < SIGNATURE_BYTES:
                    head += block[: SIGNATURE_BYTES - len(head)]
                digest.update(block)
                target.write(block)
        if size == 0:
            raise UploadRejected("The file is empty")
        _validate_signature(head, file_type, temp_path)

        hex_digest = digest.hexdigest()
        existing = find_duplicate(hex_digest)
        if existing is not None:
            raise UploadRejected(
                f"Duplicate of '{existing['filename']}' (already uploaded). Delete it first to upload again"
            )

        stored_path = settings.upload_dir / f"{document_id}.{file_type}"
        os.replace(temp_path, stored_path)
        now = utcnow()
        try:
            with db.transaction() as conn:
                conn.execute(
                    """
                    INSERT INTO documents (id, filename, stored_path, file_type, size_bytes, sha256,
                                           status, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, 'queued', ?, ?)
                    """,
                    (document_id, original, str(stored_path), file_type, size, hex_digest, now, now),
                )
        except sqlite3.IntegrityError as exc:  # a concurrent identical upload won the race
            stored_path.unlink(missing_ok=True)
            raise UploadRejected("Duplicate file detected during upload") from exc
    except UploadRejected:
        temp_path.unlink(missing_ok=True)
        log_event("warning", f"Upload rejected: {original}")
        raise
    except OSError as exc:
        temp_path.unlink(missing_ok=True)
        logger.exception("Storage failure for %s", original)
        raise UploadRejected("The server could not store the file") from exc

    log_event("info", f"Received '{original}' ({size} bytes)", document_id=document_id)
    submit_document_job(document_id)
    invalidate_snapshot()
    return get_document(document_id)


def get_document(document_id: str) -> dict | None:
    with db.transaction() as conn:
        row = conn.execute(
            """
            SELECT id, filename, file_type, size_bytes, sha256, status, error, page_count,
                   chunk_count, word_count, created_at, updated_at
            FROM documents WHERE id = ?
            """,
            (document_id,),
        ).fetchone()
    return dict(row) if row else None


def list_documents() -> list[dict]:
    with db.transaction() as conn:
        rows = conn.execute(
            """
            SELECT id, filename, file_type, size_bytes, sha256, status, error, page_count,
                   chunk_count, word_count, created_at, updated_at
            FROM documents ORDER BY created_at DESC
            """
        ).fetchall()
    return [dict(row) for row in rows]


def delete_document(document_id: str) -> dict | None:
    with db.transaction() as conn:
        row = conn.execute("SELECT filename, stored_path, chunk_count FROM documents WHERE id = ?", (document_id,)).fetchone()
        if row is None:
            return None
        # eval cases that point at this document are removed with it; otherwise they would be scored as misses
        conn.execute("DELETE FROM eval_cases WHERE expected_document_id = ?", (document_id,))
        conn.execute("DELETE FROM documents WHERE id = ?", (document_id,))  # cascades chunks, vectors and jobs
    try:
        Path(row["stored_path"]).unlink(missing_ok=True)
    except OSError:
        logger.warning("Could not remove stored file %s", row["stored_path"])
    invalidate_snapshot()
    log_event("info", f"Deleted '{row['filename']}' ({row['chunk_count']} chunk(s) removed)", document_id=document_id)
    return {"deleted": True, "id": document_id, "filename": row["filename"], "chunks_removed": row["chunk_count"]}


def preview_document(document_id: str, limit: int) -> dict | None:
    document = get_document(document_id)
    if document is None:
        return None
    with db.transaction() as conn:
        rows = conn.execute(
            "SELECT id, chunk_index, page, text, word_count FROM chunks WHERE document_id = ? "
            "ORDER BY chunk_index LIMIT ?",
            (document_id, limit),
        ).fetchall()
    return {"document": document, "chunks": [dict(row) for row in rows], "truncated": len(rows) == limit and document["chunk_count"] > limit}
