import hashlib
import re
import secrets
from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import AwareDatetime
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from sluice.core.requests import BoundedRoute, error
from sluice.identity.dependencies import CurrentUser, Session
from sluice.webhooks import responses as api
from sluice.webhooks.common import (
    Input,
    Name,
    Record,
    access,
    fields,
    page_rows,
    required,
)
from sluice.webhooks.models import ApiKey
from sluice.workspaces.router import Paging
from sluice.workspaces.schemas import Page

router = APIRouter(
    prefix="/workspaces/{id}/api-keys", tags=["Publisher keys"], route_class=BoundedRoute
)
publisher = HTTPBearer(auto_error=False, scheme_name="PublisherKey")
Publisher = Annotated[HTTPAuthorizationCredentials | None, Depends(publisher)]


class KeyCreate(Input):
    name: Name
    expires_at: AwareDatetime | None = None


def key_view(key: ApiKey) -> Record:
    return fields(
        key, "name", "key_prefix", "created_at", "expires_at", "revoked_at", "last_used_at"
    )


def digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


async def authenticate(
    session: AsyncSession,
    credentials: HTTPAuthorizationCredentials | None,
    request: Request,
    *,
    allow_idempotency: bool = False,
) -> ApiKey:
    if (
        credentials is None
        or len(request.headers.getlist("authorization")) != 1
        or not re.fullmatch(r"slk_[A-Za-z0-9_-]{43}", credentials.credentials)
    ):
        raise error(401, "invalid_publisher")
    key = await session.scalar(
        select(ApiKey)
        .where(
            ApiKey.key_hash == digest(credentials.credentials),
            ApiKey.revoked_at.is_(None),
            or_(ApiKey.expires_at.is_(None), ApiKey.expires_at > func.clock_timestamp()),
        )
        .with_for_update()
    )
    if not key:
        raise error(401, "invalid_publisher")
    if "x-workspace-id" in request.headers or request.query_params:
        raise error(422, "publisher_override_forbidden")
    if not allow_idempotency and "idempotency-key" in request.headers:
        raise error(422, "idempotency_unsupported")
    key.last_used_at = datetime.now(UTC)
    return key


@router.post("", status_code=201, response_model=api.IssuedKey)
async def issue(
    id: UUID, body: KeyCreate, response: Response, user: CurrentUser, session: Session
) -> Record:
    async with access(session, user, id, owner=True) as workspace:
        if body.expires_at and body.expires_at <= datetime.now(UTC):
            raise error(422, "invalid_expiration")
        secret = "slk_" + secrets.token_urlsafe(32)
        key = ApiKey(
            name=body.name,
            expires_at=body.expires_at,
            workspace_id=workspace.id,
            created_by=user.id,
            key_prefix=secret[:12],
            key_hash=digest(secret),
        )
        session.add(key)
        await session.flush()
        response.headers["Cache-Control"] = "no-store"
        return {**key_view(key), "key": secret}


@router.get("", response_model=Page[api.KeyInfo])
async def keys(id: UUID, user: CurrentUser, session: Session, page: Paging) -> Record:
    async with access(session, user, id, owner=True) as workspace:
        rows, info = await page_rows(
            session,
            select(ApiKey).where(ApiKey.workspace_id == workspace.id),
            ApiKey,
            page,
            f"keys/{id}/{user.public_id}",
        )
        return {**info, "items": [key_view(row[0]) for row in rows]}


@router.delete("/{key_id}", status_code=204)
async def revoke(id: UUID, key_id: UUID, user: CurrentUser, session: Session) -> Response:
    async with access(session, user, id, owner=True) as workspace:
        key = required(
            await session.scalar(
                select(ApiKey)
                .where(ApiKey.workspace_id == workspace.id, ApiKey.public_id == key_id)
                .with_for_update()
            )
        )
        key.revoked_at = key.revoked_at or datetime.now(UTC)
    return Response(status_code=204)
