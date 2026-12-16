"""Environment-driven configuration. Every value can be overridden via .env or the process environment."""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
import os
from pathlib import Path

PROJECT_DIR = Path(__file__).resolve().parents[2]

try:  # python-dotenv is optional; the process environment always wins.
    from dotenv import load_dotenv

    load_dotenv(PROJECT_DIR / ".env", override=False)
except ImportError:  # pragma: no cover
    pass


def _str(name: str, default: str) -> str:
    raw = os.getenv(name)
    return raw.strip() if raw is not None and raw.strip() else default


def _int(name: str, default: int, minimum: int = 1) -> int:
    try:
        value = int(_str(name, str(default)))
    except ValueError as exc:
        raise ValueError(f"{name} must be an integer") from exc
    if value < minimum:
        raise ValueError(f"{name} must be >= {minimum}")
    return value


def _float(name: str, default: float, minimum: float = 0.0, maximum: float = 1.0) -> float:
    try:
        value = float(_str(name, str(default)))
    except ValueError as exc:
        raise ValueError(f"{name} must be a number") from exc
    if not minimum <= value <= maximum:
        raise ValueError(f"{name} must be between {minimum} and {maximum}")
    return value


def _resolve_project_path(value: str) -> Path:
    """Relative paths are anchored at the project folder, never at the current working directory."""
    path = Path(value).expanduser()
    if not path.is_absolute():
        path = PROJECT_DIR / path
    return path.resolve()


def _csv(name: str, default: str) -> tuple[str, ...]:
    return tuple(part.strip() for part in _str(name, default).split(",") if part.strip())


@dataclass(frozen=True)
class Settings:
    app_name: str
    version: str
    data_dir: Path
    max_upload_mb: int
    allowed_extensions: tuple[str, ...]
    chunk_words: int
    chunk_overlap_words: int
    embedding_backend: str
    embedding_model: str
    embedding_dim: int
    reranker_backend: str
    reranker_model: str
    top_k: int
    candidate_pool: int
    min_relevance: float
    rrf_k: int
    max_context_chars: int
    llm_api_base: str
    llm_api_key: str
    llm_model: str
    llm_timeout_s: float
    cors_origins: tuple[str, ...]
    job_workers: int

    @property
    def db_path(self) -> Path:
        return self.data_dir / "rag.db"

    @property
    def upload_dir(self) -> Path:
        return self.data_dir / "uploads"

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024

    @property
    def llm_enabled(self) -> bool:
        return bool(self.llm_api_key)

    def ensure_dirs(self) -> None:
        self.upload_dir.mkdir(parents=True, exist_ok=True)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    embedding_backend = _str("EMBEDDING_BACKEND", "hashing").lower()
    if embedding_backend not in {"hashing", "sentence-transformers"}:
        raise ValueError("EMBEDDING_BACKEND must be 'hashing' or 'sentence-transformers'")
    reranker_backend = _str("RERANKER_BACKEND", "lexical").lower()
    if reranker_backend not in {"lexical", "cross-encoder"}:
        raise ValueError("RERANKER_BACKEND must be 'lexical' or 'cross-encoder'")

    chunk_words = _int("CHUNK_WORDS", 160, minimum=20)
    overlap = _int("CHUNK_OVERLAP_WORDS", 30, minimum=0)
    if overlap >= chunk_words:
        raise ValueError("CHUNK_OVERLAP_WORDS must be smaller than CHUNK_WORDS")

    return Settings(
        app_name="Atlas Enterprise Search",
        version="1.0.0",
        data_dir=_resolve_project_path(_str("RAG_DATA_DIR", "data")),
        max_upload_mb=_int("MAX_UPLOAD_MB", 25),
        allowed_extensions=("pdf", "docx", "txt", "csv"),
        chunk_words=chunk_words,
        chunk_overlap_words=overlap,
        embedding_backend=embedding_backend,
        embedding_model=_str("EMBEDDING_MODEL", "sentence-transformers/all-MiniLM-L6-v2"),
        embedding_dim=_int("EMBEDDING_DIM", 512, minimum=64),
        reranker_backend=reranker_backend,
        reranker_model=_str("RERANKER_MODEL", "cross-encoder/ms-marco-MiniLM-L-6-v2"),
        top_k=_int("TOP_K", 5),
        candidate_pool=_int("CANDIDATE_POOL", 20, minimum=1),
        min_relevance=_float("MIN_RELEVANCE", 0.4),
        rrf_k=_int("RRF_K", 60),
        max_context_chars=_int("MAX_CONTEXT_CHARS", 3000, minimum=500),
        llm_api_base=_str("LLM_API_BASE", "https://api.openai.com/v1"),
        llm_api_key=_str("LLM_API_KEY", ""),
        llm_model=_str("LLM_MODEL", "gpt-4o-mini"),
        llm_timeout_s=_float("LLM_TIMEOUT_S", 30.0, minimum=1.0, maximum=300.0),
        cors_origins=_csv("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"),
        job_workers=_int("JOB_WORKERS", 2),
    )
