"""Shared dashboard request scope and bounded keyset pages."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated, Any
from uuid import UUID

from fastapi import Header
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import Select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession

from sluice.core.requests import error
from sluice.db.transactions import transaction
from sluice.identity.models import User
from sluice.workspaces.authorization import require_membership
from sluice.workspaces.models import Workspace
from sluice.workspaces.pagination import Pagination

WorkspaceId = Annotated[UUID, Header(alias="X-Workspace-Id")]
Name = Annotated[str, Field(min_length=1, max_length=150)]
EventType = Annotated[
    str, Field(min_length=1, max_length=255, pattern=r"^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*$")
]
type Record = dict[str, Any]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


@asynccontextmanager
async def access(
    session: AsyncSession, user: User, wid: UUID, *, owner: bool = False
) -> AsyncIterator[Workspace]:
    async with transaction(session):
        workspace, _ = await require_membership(
            session, user, wid, required_role="owner" if owner else None
        )
        yield workspace


def required[T](value: T | None) -> T:
    if value is None:
        raise error(404, "resource_not_found")
    return value


def fields(row: Any, *names: str) -> Record:
    return {"id": row.public_id, **{k: getattr(row, k) for k in names}}


async def page_rows[*Columns](
    session: AsyncSession,
    query: Select[Any, *Columns],
    model: Any,
    page: Pagination,
    scope: str,
) -> tuple[list[Any], Record]:
    stamp, uid = model.created_at, model.public_id
    if pos := page.after(scope):
        query = query.where(tuple_(stamp, uid) < pos)
    rows = list(
        (
            await session.execute(query.order_by(stamp.desc(), uid.desc()).limit(page.limit + 1))
        ).all()
    )
    more = len(rows) > page.limit
    items = rows[: page.limit]
    cursor = None
    if more:
        last = items[-1][0]
        cursor = page.encode(scope, last.created_at, last.public_id)
    return items, {"has_more": more, "next_cursor": cursor}
