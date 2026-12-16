from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))


@pytest.fixture()
def isolated_env(tmp_path, monkeypatch):
    """Point the app at a fresh data directory and reset every cached component."""
    monkeypatch.setenv("RAG_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("LLM_API_KEY", "")
    monkeypatch.setenv("EMBEDDING_BACKEND", "hashing")
    monkeypatch.setenv("RERANKER_BACKEND", "lexical")
    monkeypatch.setenv("MIN_RELEVANCE", "0.4")
    monkeypatch.setenv("CHUNK_WORDS", "60")
    monkeypatch.setenv("CHUNK_OVERLAP_WORDS", "10")

    from app.retrieval import reset_retrieval_caches

    reset_retrieval_caches()
    yield tmp_path
    reset_retrieval_caches()


@pytest.fixture()
def client(isolated_env):
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as test_client:
        yield test_client


SAMPLE_DIR = BACKEND_DIR.parent / "sample_docs"
