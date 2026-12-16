from __future__ import annotations

import json
import uuid

from fastapi import APIRouter, HTTPException

from .. import db
from ..analytics import record_query
from ..db import utcnow
from ..rag import answer_question
from ..schemas import ConversationCreate, MessageCreate

router = APIRouter(prefix="/conversations", tags=["conversations"])
DEFAULT_TITLE = "New conversation"


def _conversation_or_404(conn, conversation_id: str):
    row = conn.execute("SELECT * FROM conversations WHERE id = ?", (conversation_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return row


def _message_out(row) -> dict:
    data = dict(row)
    data["citations"] = json.loads(data.pop("citations") or "[]")
    data["refused"] = bool(data["refused"])
    data["partial"] = bool(data.get("partial"))
    data.pop("seq", None)
    return data


@router.get("")
def list_conversations() -> dict:
    with db.transaction() as conn:
        rows = conn.execute(
            """
            SELECT c.id, c.title, c.created_at, c.updated_at,
                   (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count
            FROM conversations c ORDER BY c.updated_at DESC
            """
        ).fetchall()
    return {"conversations": [dict(row) for row in rows]}


@router.post("", status_code=201)
def create_conversation(body: ConversationCreate | None = None) -> dict:
    now = utcnow()
    title = DEFAULT_TITLE
    if body and body.title and body.title.strip():
        title = body.title.strip()[:120]
    conversation_id = uuid.uuid4().hex
    with db.transaction() as conn:
        conn.execute(
            "INSERT INTO conversations (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)",
            (conversation_id, title, now, now),
        )
    return {"id": conversation_id, "title": title, "created_at": now, "updated_at": now, "message_count": 0}


@router.get("/{conversation_id}")
def get_conversation(conversation_id: str) -> dict:
    with db.transaction() as conn:
        conversation = dict(_conversation_or_404(conn, conversation_id))
        messages = conn.execute(
            "SELECT * FROM messages WHERE conversation_id = ? ORDER BY seq", (conversation_id,)
        ).fetchall()
    conversation["messages"] = [_message_out(row) for row in messages]
    return conversation


@router.delete("/{conversation_id}")
def delete_conversation(conversation_id: str) -> dict:
    with db.transaction() as conn:
        _conversation_or_404(conn, conversation_id)
        conn.execute("DELETE FROM conversations WHERE id = ?", (conversation_id,))
    return {"deleted": True, "id": conversation_id}


@router.post("/{conversation_id}/messages", status_code=201)
def post_message(conversation_id: str, body: MessageCreate) -> dict:
    with db.transaction() as conn:
        _conversation_or_404(conn, conversation_id)

    answer = answer_question(body.content)
    record_query(
        query=body.content,
        endpoint="chat",
        mode=answer.mode,
        result_count=len(answer.citations),
        top_relevance=answer.top_relevance,
        refused=answer.refused,
        latency_ms=answer.latency_ms,
    )

    now = utcnow()
    user_id, assistant_id = uuid.uuid4().hex, uuid.uuid4().hex
    citations = json.dumps([citation.__dict__ for citation in answer.citations])
    with db.transaction() as conn:
        conversation = _conversation_or_404(conn, conversation_id)
        conn.execute(
            "INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, 'user', ?, ?)",
            (user_id, conversation_id, body.content, now),
        )
        conn.execute(
            """
            INSERT INTO messages (id, conversation_id, role, content, answer_mode, model, refused, partial, citations,
                                  latency_ms, created_at)
            VALUES (?, ?, 'assistant', ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                assistant_id,
                conversation_id,
                answer.text,
                answer.mode,
                answer.model,
                int(answer.refused),
                int(answer.partial),
                citations,
                answer.latency_ms,
                now,
            ),
        )
        title = conversation["title"]
        if title == DEFAULT_TITLE:
            title = body.content[:60].rstrip() + ("…" if len(body.content) > 60 else "")
        conn.execute("UPDATE conversations SET title = ?, updated_at = ? WHERE id = ?", (title, now, conversation_id))
        user_row = conn.execute("SELECT * FROM messages WHERE id = ?", (user_id,)).fetchone()
        assistant_row = conn.execute("SELECT * FROM messages WHERE id = ?", (assistant_id,)).fetchone()

    return {
        "conversation_id": conversation_id,
        "user_message": _message_out(user_row),
        "assistant_message": _message_out(assistant_row),
        "llm_error": answer.llm_error,
    }
