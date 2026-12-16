"""Request validation models. Responses are plain JSON built from validated database rows."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, field_validator


def _strip_not_blank(value: str) -> str:
    stripped = value.strip()
    if not stripped:
        raise ValueError("must not be blank")
    return stripped


class SearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=1000)
    top_k: int = Field(default=5, ge=1, le=20)
    mode: Literal["hybrid", "keyword", "semantic"] = "hybrid"

    @field_validator("query")
    @classmethod
    def check_query(cls, value: str) -> str:
        return _strip_not_blank(value)


class ConversationCreate(BaseModel):
    title: str | None = Field(default=None, max_length=120)


class MessageCreate(BaseModel):
    content: str = Field(min_length=1, max_length=2000)

    @field_validator("content")
    @classmethod
    def check_content(cls, value: str) -> str:
        return _strip_not_blank(value)


class EvalCaseCreate(BaseModel):
    query: str = Field(min_length=1, max_length=1000)
    expected_document_id: str | None = Field(default=None, max_length=64)
    expect_refusal: bool = False

    @field_validator("query")
    @classmethod
    def check_query(cls, value: str) -> str:
        return _strip_not_blank(value)
