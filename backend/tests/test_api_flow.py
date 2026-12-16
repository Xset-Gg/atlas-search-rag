"""End-to-end tests: upload -> background processing -> hybrid search -> grounded chat -> analytics -> deletion."""

from __future__ import annotations

import io
import time
from pathlib import Path

import pytest

from conftest import SAMPLE_DIR


def _wait_until_settled(client, expected_count: int, timeout: float = 60.0) -> list[dict]:
    deadline = time.time() + timeout
    while time.time() < deadline:
        documents = client.get("/api/documents").json()["documents"]
        if len(documents) >= expected_count and all(d["status"] in ("ready", "failed") for d in documents):
            return documents
        time.sleep(0.1)
    raise AssertionError("documents did not finish processing in time")


def _upload(client, filename: str, content: bytes, content_type: str = "text/plain"):
    return client.post("/api/documents", files={"files": (filename, io.BytesIO(content), content_type)})


def _sample(name: str) -> bytes:
    return (SAMPLE_DIR / name).read_bytes()


@pytest.fixture()
def loaded(client):
    """Upload all four sample formats and wait until they are indexed."""
    files = [
        ("employee_handbook.txt", "text/plain"),
        ("warehouse_inventory.csv", "text/csv"),
        ("product_roadmap_2027.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
        ("international_shipping_guide.pdf", "application/pdf"),
    ]
    for name, content_type in files:
        response = client.post("/api/documents", files={"files": (name, io.BytesIO(_sample(name)), content_type)})
        assert response.status_code == 202, response.text
        assert response.json()["rejected"] == []
    documents = _wait_until_settled(client, expected_count=4)
    assert all(d["status"] == "ready" for d in documents), documents
    return {d["filename"]: d for d in documents}


def test_health_reports_active_backends(client):
    body = client.get("/api/health").json()
    assert body["status"] == "ok"
    assert body["embedding"]["active"].startswith("hashing-")
    assert body["answer_modes"]["llm"] is False


def test_all_four_formats_are_parsed_chunked_and_persisted(client, loaded):
    for name, document in loaded.items():
        assert document["chunk_count"] > 0, name
        assert document["word_count"] > 0, name
    assert loaded["international_shipping_guide.pdf"]["page_count"] == 2

    preview = client.get(f"/api/documents/{loaded['employee_handbook.txt']['id']}/preview").json()
    assert preview["document"]["chunk_count"] == len(preview["chunks"]) or preview["truncated"]


def test_duplicate_and_invalid_uploads_are_rejected_with_reasons(client, loaded):
    duplicate = _upload(client, "copy.txt", _sample("employee_handbook.txt"))
    assert duplicate.status_code == 422
    assert "Duplicate" in duplicate.json()["rejected"][0]["reason"]

    unsupported = _upload(client, "script.exe", b"MZ\x00\x00")
    assert unsupported.status_code == 422
    assert "Unsupported file type" in unsupported.json()["rejected"][0]["reason"]

    fake_pdf = _upload(client, "fake.pdf", b"not really a pdf", "application/pdf")
    assert fake_pdf.status_code == 422
    assert "valid PDF" in fake_pdf.json()["rejected"][0]["reason"]

    binary_txt = _upload(client, "blob.txt", b"abc\x00def")
    assert binary_txt.status_code == 422


def test_path_traversal_in_filename_is_neutralised(client):
    response = _upload(client, "../../etc/evil name.txt", b"Harmless content about shipping containers.")
    assert response.status_code == 202
    stored = response.json()["accepted"][0]
    assert stored["filename"] == "evil name.txt"
    _wait_until_settled(client, expected_count=1)


def test_hybrid_search_ranks_the_relevant_document_first(client, loaded):
    response = client.post("/api/search", json={"query": "How many days of annual leave do employees receive?", "top_k": 3})
    assert response.status_code == 200
    body = response.json()
    assert body["refused"] is False
    assert body["results"][0]["filename"] == "employee_handbook.txt"
    assert body["results"][0]["scores"]["relevance"] > body["min_relevance"]
    assert set(body["results"][0]["scores"]) == {"relevance", "bm25", "dense", "rrf"}

    csv_hit = client.post("/api/search", json={"query": "forklift battery quantity on hand", "top_k": 3}).json()
    assert csv_hit["results"][0]["filename"] == "warehouse_inventory.csv"


def test_keyword_and_semantic_modes_are_supported(client, loaded):
    keyword = client.post("/api/search", json={"query": "cold storage temperature", "mode": "keyword"}).json()
    assert keyword["mode"] == "keyword" and keyword["results"]
    semantic = client.post("/api/search", json={"query": "cold storage temperature", "mode": "semantic"}).json()
    assert semantic["mode"] == "semantic"
    invalid = client.post("/api/search", json={"query": "x", "mode": "fuzzy"})
    assert invalid.status_code == 422


def test_search_validation_rejects_blank_and_oversized_queries(client):
    assert client.post("/api/search", json={"query": "   "}).status_code == 422
    assert client.post("/api/search", json={"query": "a" * 1001}).status_code == 422
    assert client.post("/api/search", json={"query": "ok", "top_k": 0}).status_code == 422


def test_grounded_answer_cites_the_source_document(client, loaded):
    conversation = client.post("/api/conversations", json={}).json()
    response = client.post(
        f"/api/conversations/{conversation['id']}/messages",
        json={"content": "What is the laptop password policy?"},
    )
    assert response.status_code == 201
    assistant = response.json()["assistant_message"]
    assert assistant["refused"] is False
    assert assistant["answer_mode"] == "extractive"
    assert "[1]" in assistant["content"]
    cited_files = {citation["filename"] for citation in assistant["citations"]}
    assert "employee_handbook.txt" in cited_files
    for citation in assistant["citations"]:
        assert citation["chunk_id"] and citation["document_id"] and citation["snippet"]


def test_unsupported_question_is_refused_without_citations(client, loaded):
    conversation = client.post("/api/conversations", json={}).json()
    response = client.post(
        f"/api/conversations/{conversation['id']}/messages",
        json={"content": "Who won the 1998 football world cup in Paris?"},
    )
    assistant = response.json()["assistant_message"]
    assert assistant["refused"] is True
    assert assistant["answer_mode"] == "refusal"
    assert assistant["citations"] == []
    assert "couldn't find" in assistant["content"]


def test_conversation_history_persists_and_is_titled_from_first_question(client, loaded):
    conversation = client.post("/api/conversations", json={}).json()
    client.post(f"/api/conversations/{conversation['id']}/messages", json={"content": "How many sick leave days are there?"})
    client.post(f"/api/conversations/{conversation['id']}/messages", json={"content": "Do they carry over?"})

    stored = client.get(f"/api/conversations/{conversation['id']}").json()
    assert [m["role"] for m in stored["messages"]] == ["user", "assistant", "user", "assistant"]
    assert stored["title"].startswith("How many sick leave days")
    listing = client.get("/api/conversations").json()["conversations"]
    assert listing[0]["message_count"] == 4


def test_llm_mode_uses_mocked_provider_and_falls_back_on_failure(client, loaded, monkeypatch):
    import httpx

    from app.config import get_settings

    monkeypatch.setenv("LLM_API_KEY", "test-key")
    get_settings.cache_clear()

    class FakeResponse:
        status_code = 200

        def raise_for_status(self):
            return None

        def json(self):
            return {"choices": [{"message": {"content": "Employees get 25 days of paid annual leave [1]."}}]}

    calls = []

    def fake_post(url, **kwargs):
        calls.append((url, kwargs))
        return FakeResponse()

    monkeypatch.setattr(httpx, "post", fake_post)
    conversation = client.post("/api/conversations", json={}).json()
    answered = client.post(
        f"/api/conversations/{conversation['id']}/messages",
        json={"content": "How many days of annual leave?"},
    ).json()["assistant_message"]
    assert answered["answer_mode"] == "llm"
    assert answered["model"] == "gpt-4o-mini"
    assert "25 days" in answered["content"]
    assert calls and calls[0][0].endswith("/chat/completions")
    assert "Passages:" in calls[0][1]["json"]["messages"][1]["content"]

    def failing_post(url, **kwargs):
        raise httpx.ConnectError("network down")

    monkeypatch.setattr(httpx, "post", failing_post)
    fallback = client.post(
        f"/api/conversations/{conversation['id']}/messages",
        json={"content": "How many days of annual leave?"},
    ).json()
    assert fallback["assistant_message"]["answer_mode"] == "extractive"
    assert fallback["llm_error"] and "ConnectError" in fallback["llm_error"]
    get_settings.cache_clear()


def test_processing_logs_and_job_status_are_recorded(client, loaded):
    logs = client.get("/api/logs?limit=500").json()["logs"]
    messages = " ".join(entry["message"] for entry in logs)
    assert "indexed in" in messages and "Generated" in messages

    jobs = client.get("/api/jobs").json()["jobs"]
    assert jobs and all(job["status"] in ("succeeded", "failed") for job in jobs)
    assert client.get(f"/api/jobs/{jobs[0]['id']}").status_code == 200
    assert client.get("/api/jobs/does-not-exist").status_code == 404


def test_analytics_match_the_database(client, loaded):
    client.post("/api/search", json={"query": "annual leave days"})
    client.post("/api/search", json={"query": "annual leave days"})
    client.post("/api/search", json={"query": "lunar rover maintenance schedule"})

    from app import db

    with db.transaction() as conn:
        db_total_queries = conn.execute("SELECT COUNT(*) FROM query_logs").fetchone()[0]
        db_ready = conn.execute("SELECT COUNT(*) FROM documents WHERE status='ready'").fetchone()[0]
        db_refused = conn.execute("SELECT COALESCE(SUM(refused),0) FROM query_logs").fetchone()[0]

    stats = client.get("/api/stats").json()["overview"]
    assert stats["queries"]["total"] == db_total_queries == 3
    assert stats["queries"]["refused"] == db_refused == 1
    assert stats["documents"]["ready"] == db_ready == 4

    report = client.get("/api/analytics?days=7").json()
    assert len(report["daily"]) == 7
    assert sum(day["queries"] for day in report["daily"]) == 3
    top = report["breakdowns"]["top_queries"][0]
    assert top["n"] == 2 and "annual" in top["query"].lower()


def test_evaluation_runs_hit_rate_mrr_and_refusal_accuracy(client, loaded):
    documents = {d["filename"]: d for d in client.get("/api/documents").json()["documents"]}
    client.post("/api/evaluation/cases", json={
        "query": "forklift battery quantity", "expected_document_id": documents["warehouse_inventory.csv"]["id"]})
    client.post("/api/evaluation/cases", json={
        "query": "express delivery within 48 hours", "expected_document_id": documents["international_shipping_guide.pdf"]["id"]})
    client.post("/api/evaluation/cases", json={"query": "stock price of the parent company", "expect_refusal": True})

    run = client.post("/api/evaluation/run").json()
    assert run["answerable_cases"] == 2 and run["refusal_cases"] == 1
    assert run["hit_rate"] == 1.0
    assert run["mrr"] == 1.0
    assert run["refusal_accuracy"] == 1.0
    assert all(item["passed"] for item in run["details"])
    assert client.get("/api/evaluation/runs").json()["runs"][0]["id"] == run["id"]


def test_evaluation_rejects_unknown_documents_and_empty_runs(client, loaded):
    assert client.post("/api/evaluation/run").status_code == 422
    missing = client.post("/api/evaluation/cases", json={"query": "x", "expected_document_id": "nope"})
    assert missing.status_code == 404
    no_expectation = client.post("/api/evaluation/cases", json={"query": "annual leave"})
    assert no_expectation.status_code == 422


def test_deleting_a_document_removes_chunks_file_and_search_results(client, loaded):
    from app import db

    handbook = loaded["employee_handbook.txt"]
    with db.transaction() as conn:
        stored_path = Path(conn.execute("SELECT stored_path FROM documents WHERE id = ?", (handbook["id"],)).fetchone()[0])
    assert stored_path.exists()
    response = client.delete(f"/api/documents/{handbook['id']}")
    assert not stored_path.exists()
    assert response.status_code == 200
    assert response.json()["chunks_removed"] == handbook["chunk_count"]
    assert client.get(f"/api/documents/{handbook['id']}").status_code == 404

    after = client.post("/api/search", json={"query": "annual leave days"}).json()
    assert all(hit["filename"] != "employee_handbook.txt" for hit in after["results"])
    assert client.delete(f"/api/documents/{handbook['id']}").status_code == 404


def test_upload_limit_is_enforced(client, monkeypatch):
    monkeypatch.setenv("MAX_UPLOAD_MB", "1")
    from app.config import get_settings

    get_settings.cache_clear()
    big = b"word " * (1024 * 1024 // 5 + 10)
    response = _upload(client, "big.txt", big)
    assert response.status_code == 422
    assert "limit" in response.json()["rejected"][0]["reason"]
    get_settings.cache_clear()


def test_empty_upload_and_missing_files_are_validated(client):
    response = _upload(client, "empty.txt", b"")
    assert response.status_code == 422
    assert "empty" in response.json()["rejected"][0]["reason"]
    assert client.post("/api/documents").status_code == 422


def test_deleting_a_document_also_removes_its_evaluation_cases(client, loaded):
    """Regression: orphaned cases used to be scored as misses, so hit rate dropped after a delete."""
    leave = loaded["employee_handbook.txt"]
    shipping = loaded["international_shipping_guide.pdf"]
    client.post("/api/evaluation/cases", json={"query": "annual leave days", "expected_document_id": leave["id"]})
    client.post("/api/evaluation/cases", json={"query": "express delivery 48 hours", "expected_document_id": shipping["id"]})

    client.delete(f"/api/documents/{shipping['id']}")
    cases = client.get("/api/evaluation/cases").json()["cases"]
    assert [c["expected_filename"] for c in cases] == ["employee_handbook.txt"]

    run = client.post("/api/evaluation/run").json()
    assert run["answerable_cases"] == 1
    assert run["hit_rate"] == 1.0


def test_init_db_upgrades_a_database_created_before_a_column_was_added(isolated_env):
    """Regression: an existing messages table without `partial` must be migrated, not left to fail with 500."""
    import sqlite3
    from app import db

    from app.config import get_settings

    settings = get_settings()
    settings.ensure_dirs()
    legacy = sqlite3.connect(settings.db_path)
    legacy.executescript("""
        CREATE TABLE messages (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL,
            conversation_id TEXT NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL,
            refused INTEGER NOT NULL DEFAULT 0, citations TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL);
    """)
    legacy.commit()
    legacy.close()

    db.init_db()
    db.init_db()  # idempotent on a second start
    with db.transaction() as conn:
        columns = {row[1] for row in conn.execute("PRAGMA table_info(messages)")}
    assert "partial" in columns
