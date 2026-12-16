"""Embedding backends.

* ``hashing`` (default): dependency-free, deterministic feature-hashing embeddings built from stems,
  bigrams and character trigrams. It runs anywhere with no model download, but it captures lexical
  and sub-word similarity rather than deep semantics.
* ``sentence-transformers``: optional dense semantic model (CPU-compatible). If the package or model
  cannot be loaded, the system falls back to hashing and records the reason.
"""

from __future__ import annotations

import logging
import zlib
from functools import lru_cache
from typing import Protocol

import numpy as np

from .config import get_settings
from .text_processing import analyze, bigrams

logger = logging.getLogger(__name__)


class Embedder(Protocol):
    name: str
    dim: int
    fallback_reason: str | None

    def embed(self, texts: list[str]) -> np.ndarray: ...


class HashingEmbedder:
    def __init__(self, dim: int = 512, fallback_reason: str | None = None) -> None:
        self.dim = dim
        self.name = f"hashing-{dim}"
        self.fallback_reason = fallback_reason

    def embed(self, texts: list[str]) -> np.ndarray:
        matrix = np.zeros((len(texts), self.dim), dtype=np.float32)
        for row, text in enumerate(texts):
            matrix[row] = self._embed_one(text)
        return matrix

    def _embed_one(self, text: str) -> np.ndarray:
        tokens = analyze(text)
        features: list[tuple[str, float]] = [(token, 1.0) for token in tokens]
        features += [(pair, 0.5) for pair in bigrams(tokens)]
        for token in tokens:
            if len(token) >= 4:
                padded = f"#{token}#"
                features.extend((padded[i : i + 3], 0.25) for i in range(len(padded) - 2))

        vector = np.zeros(self.dim, dtype=np.float32)
        for feature, weight in features:
            digest = zlib.crc32(feature.encode("utf-8"))
            sign = -1.0 if (digest >> 31) & 1 else 1.0  # signed hashing reduces collision bias
            vector[digest % self.dim] += sign * weight
        norm = float(np.linalg.norm(vector))
        if norm > 0:
            vector /= norm
        return vector


class SentenceTransformerEmbedder:
    def __init__(self, model_name: str) -> None:
        from sentence_transformers import SentenceTransformer  # lazy: optional dependency

        self.model = SentenceTransformer(model_name, device="cpu")
        self.name = model_name
        self.dim = int(self.model.get_sentence_embedding_dimension())
        self.fallback_reason = None

    def embed(self, texts: list[str]) -> np.ndarray:
        vectors = self.model.encode(texts, batch_size=32, normalize_embeddings=True, convert_to_numpy=True)
        return np.asarray(vectors, dtype=np.float32)


@lru_cache(maxsize=1)
def get_embedder() -> Embedder:
    settings = get_settings()
    if settings.embedding_backend == "sentence-transformers":
        try:
            embedder = SentenceTransformerEmbedder(settings.embedding_model)
            logger.info("Embedding backend active: %s", embedder.name)
            return embedder
        except Exception as exc:  # missing package, no network, bad model name, ...
            reason = f"sentence-transformers unavailable ({exc.__class__.__name__}: {exc})"
            logger.warning("%s; falling back to hashing embeddings", reason)
            return HashingEmbedder(settings.embedding_dim, fallback_reason=reason)
    logger.info("Embedding backend active: hashing-%d", settings.embedding_dim)
    return HashingEmbedder(settings.embedding_dim)
