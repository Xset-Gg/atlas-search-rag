"""Retrieval evaluation: measures hit rate, MRR, refusal accuracy and latency over stored test cases."""

from __future__ import annotations

import json
import uuid

from . import db
from .config import get_settings
from .db import utcnow
from .retrieval import search


class EmptyEvaluationError(Exception):
    """No evaluation cases exist yet."""


def create_case(query: str, expected_document_id: str | None, expect_refusal: bool) -> dict:
    case_id = uuid.uuid4().hex
    with db.transaction() as conn:
        if not expect_refusal:
            if not expected_document_id:
                raise ValueError("expected_document_id is required unless expect_refusal is true")
            exists = conn.execute("SELECT status FROM documents WHERE id = ?", (expected_document_id,)).fetchone()
            if exists is None:
                raise LookupError("expected document not found")
            if exists["status"] != "ready":
                raise ValueError("expected document is not ready yet")
        conn.execute(
            "INSERT INTO eval_cases (id, query, expected_document_id, expect_refusal, created_at) VALUES (?, ?, ?, ?, ?)",
            (case_id, query, None if expect_refusal else expected_document_id, int(expect_refusal), utcnow()),
        )
    return get_case(case_id)


def get_case(case_id: str) -> dict | None:
    with db.transaction() as conn:
        row = conn.execute(
            """
            SELECT c.id, c.query, c.expected_document_id, c.expect_refusal, c.created_at, d.filename AS expected_filename
            FROM eval_cases c LEFT JOIN documents d ON d.id = c.expected_document_id
            WHERE c.id = ?
            """,
            (case_id,),
        ).fetchone()
    if row is None:
        return None
    data = dict(row)
    data["expect_refusal"] = bool(data["expect_refusal"])
    return data


def list_cases() -> list[dict]:
    with db.transaction() as conn:
        rows = conn.execute(
            """
            SELECT c.id, c.query, c.expected_document_id, c.expect_refusal, c.created_at, d.filename AS expected_filename
            FROM eval_cases c LEFT JOIN documents d ON d.id = c.expected_document_id
            ORDER BY c.created_at
            """
        ).fetchall()
    cases = []
    for row in rows:
        data = dict(row)
        data["expect_refusal"] = bool(data["expect_refusal"])
        cases.append(data)
    return cases


def delete_case(case_id: str) -> bool:
    with db.transaction() as conn:
        return conn.execute("DELETE FROM eval_cases WHERE id = ?", (case_id,)).rowcount > 0


def run_evaluation() -> dict:
    settings = get_settings()
    cases = list_cases()
    if not cases:
        raise EmptyEvaluationError("Add at least one evaluation case before running the evaluation")

    orphaned = [c for c in cases if not c["expect_refusal"] and not c["expected_document_id"]]
    cases = [c for c in cases if c not in orphaned]
    if not cases:
        raise EmptyEvaluationError("Every evaluation case points at a deleted document; add a new case and run again")

    details: list[dict] = []
    answerable = hits = refusal_cases = refusal_correct = 0
    reciprocal_ranks = 0.0
    latencies: list[float] = []
    for case in cases:
        result = search(case["query"], top_k=settings.top_k, mode="hybrid")
        latencies.append(result.latency_ms)
        refused = not result.hits or result.top_relevance < settings.min_relevance
        entry = {
            "case_id": case["id"],
            "query": case["query"],
            "expect_refusal": case["expect_refusal"],
            "refused": refused,
            "top_relevance": result.top_relevance,
            "latency_ms": result.latency_ms,
            "top_documents": [hit.filename for hit in result.hits],
        }
        if case["expect_refusal"]:
            refusal_cases += 1
            entry["passed"] = refused
            refusal_correct += int(refused)
            entry["rank"] = None
        else:
            answerable += 1
            ranks = [hit.rank for hit in result.hits if hit.document_id == case["expected_document_id"]]
            rank = ranks[0] if ranks else None
            entry["rank"] = rank
            entry["expected_filename"] = case["expected_filename"]
            entry["passed"] = rank is not None
            if rank is not None:
                hits += 1
                reciprocal_ranks += 1.0 / rank
        details.append(entry)

    run = {
        "id": uuid.uuid4().hex,
        "created_at": utcnow(),
        "total_cases": len(cases),
        "answerable_cases": answerable,
        "refusal_cases": refusal_cases,
        "hit_rate": round(hits / answerable, 4) if answerable else None,
        "mrr": round(reciprocal_ranks / answerable, 4) if answerable else None,
        "refusal_accuracy": round(refusal_correct / refusal_cases, 4) if refusal_cases else None,
        "avg_latency_ms": round(sum(latencies) / len(latencies), 2),
        "details": details,
    }
    with db.transaction() as conn:
        conn.execute(
            """
            INSERT INTO eval_runs (id, created_at, total_cases, answerable_cases, refusal_cases, hit_rate, mrr,
                                   refusal_accuracy, avg_latency_ms, details)
            VALUES (:id, :created_at, :total_cases, :answerable_cases, :refusal_cases, :hit_rate, :mrr,
                    :refusal_accuracy, :avg_latency_ms, :details_json)
            """,
            {**run, "details_json": json.dumps(details)},
        )
    return run


def list_runs(limit: int = 20) -> list[dict]:
    with db.transaction() as conn:
        rows = conn.execute(
            "SELECT id, created_at, total_cases, answerable_cases, refusal_cases, hit_rate, mrr, "
            "refusal_accuracy, avg_latency_ms, details FROM eval_runs ORDER BY created_at DESC LIMIT ?",
            (limit,),
        ).fetchall()
    runs = []
    for row in rows:
        data = dict(row)
        data["details"] = json.loads(data["details"])
        runs.append(data)
    return runs
