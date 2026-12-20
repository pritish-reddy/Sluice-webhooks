from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

type Role = Literal["owner", "member"]


class WorkspaceCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=150, pattern=r"^[^\x00]+$")
    slug: str = Field(min_length=1, max_length=100, pattern=r"^[A-Za-z0-9]+(-[A-Za-z0-9]+)*$")

    @field_validator("slug")
    @classmethod
    def canonical_slug(cls, value: str) -> str:
        return value.lower()


class WorkspaceView(BaseModel):
    id: UUID
    name: str
    slug: str
    role: Role
    created_at: datetime
    updated_at: datetime


class MemberView(BaseModel):
    id: UUID = Field(description="Member's public user UUID")
    full_name: str | None
    avatar_url: str | None
    role: Role
    joined_at: datetime


class Page[T](BaseModel):
    items: list[T]
    has_more: bool
    next_cursor: str | None
