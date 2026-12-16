"""FastAPI application entry point: uvicorn app.main:app --app-dir backend"""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import db
from .api import analytics, chat, documents, evaluation, search, system
from .config import get_settings
from .jobs import recover_unfinished_jobs
from .logging_setup import configure_logging

logger = logging.getLogger("rag.app")


@asynccontextmanager
async def lifespan(_: FastAPI):
    configure_logging()
    db.init_db()
    recovered = recover_unfinished_jobs()
    logger.info("Database ready; requeued %d unfinished document(s)", recovered)
    yield


settings = get_settings()
app = FastAPI(title=settings.app_name, version=settings.version, lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(settings.cors_origins),
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)

for router in (system.router, documents.router, search.router, chat.router, analytics.router, evaluation.router):
    app.include_router(router, prefix="/api")


@app.exception_handler(Exception)
async def unhandled_exception(_: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled error: %s", exc)
    return JSONResponse(status_code=500, content={"detail": "Internal server error. Check the backend logs."})
