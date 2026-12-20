"""Shared dashboard request scope and bounded keyset pages."""

import json
from collections.abc import AsyncIterator, Callable, Coroutine
from contextlib import asynccontextmanager
from http import HTTPStatus
from typing import Annotated, Any
from uuid import UUID

from fastapi import Header, Request, Response
from fastapi.routing import APIRoute
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import Select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession

from sluice.core.errors import SluiceError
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


def error(status: int, code: str) -> SluiceError:
    return SluiceError(
        status=status,
        code=code,
        title=HTTPStatus(status).phrase,
        detail=code.replace("_", " ").capitalize() + ".",
        headers={"WWW-Authenticate": "Bearer"} if status == 401 else None,
    )


def validate_json(value: Any, depth: int = 0) -> None:
    if depth > 32 or (isinstance(value, str) and "\x00" in value):
        raise ValueError
    if isinstance(value, dict):
        for key, item in value.items():
            validate_json(key, depth + 1)
            validate_json(item, depth + 1)
    elif isinstance(value, list):
        for item in value:
            validate_json(item, depth + 1)


class BoundedRoute(APIRoute):
    def get_route_handler(self) -> Callable[[Request], Coroutine[Any, Any, Response]]:
        handler = super().get_route_handler()

        async def bounded(request: Request) -> Response:
            if len(request.headers.getlist("x-workspace-id")) > 1:
                raise error(422, "ambiguous_workspace")
            if request.method not in {"POST", "PATCH"}:
                return await handler(request)
            limit = request.app.state.settings.webhook_body_limit
            data = bytearray()
            async for chunk in request.stream():
                if len(data) + len(chunk) > limit:
                    raise error(413, "request_too_large")
                data.extend(chunk)

            # JSONB rejects embedded NULs and non-finite numbers. Bound nesting before validation.
            if data:
                try:
                    value = json.loads(data.decode("utf-8"))
                    validate_json(value)
                    json.dumps(value, ensure_ascii=False, allow_nan=False).encode()
                except ValueError, RecursionError, OverflowError:
                    raise error(422, "invalid_json") from None

            async def receive() -> Record:
                return {"type": "http.request", "body": bytes(data), "more_body": False}

            return await handler(Request(request.scope, receive))

        return bounded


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
