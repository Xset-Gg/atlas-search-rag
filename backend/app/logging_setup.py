"""Console logging configuration. Persistent processing logs live in the database (see logs.py)."""

from __future__ import annotations

import logging
import os
import sys


def configure_logging() -> None:
    level = os.getenv("LOG_LEVEL", "INFO").strip().upper() or "INFO"
    root = logging.getLogger()
    if not any(getattr(handler, "_rag_handler", False) for handler in root.handlers):
        handler = logging.StreamHandler(sys.stdout)
        handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)-8s %(name)s: %(message)s"))
        handler._rag_handler = True  # type: ignore[attr-defined]
        root.addHandler(handler)
    root.setLevel(level)
