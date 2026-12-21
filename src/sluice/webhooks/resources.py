import base64
import secrets
from collections import defaultdict
from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Request, Response
from pydantic import Field
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from sluice.core.requests import BoundedRoute, error
from sluice.identity.dependencies import CurrentUser, Session
from sluice.webhooks import responses as api
from sluice.webhooks.common import (
    EventType,
    Input,
    Name,
    Record,
    WorkspaceId,
    access,
    fields,
    page_rows,
    required,
)
from sluice.webhooks.models import Application, Endpoint, EndpointSecret, Subscription
from sluice.webhooks.transport import Outbound
from sluice.workspaces.router import Paging
from sluice.workspaces.schemas import Page

router = APIRouter(tags=["Recipients"], route_class=BoundedRoute)
External = Annotated[str, Field(min_length=1, max_length=255)]
Url = Annotated[str, Field(min_length=1, max_length=2048)]
Description = Annotated[str, Field(max_length=500)]
Subscriptions = Annotated[list[EventType], Field(max_length=50)]


class AppCreate(Input):
    name: Name
    external_id: External | None = None
    metadata: Record = Field(default_factory=dict)


class AppPatch(Input):
    name: Name | None = None
    external_id: External | None = None
    metadata: Record | None = None
    is_active: bool | None = None


class EndpointCreate(Input):
    url: Url
    subscriptions: Subscriptions
    description: Description | None = None
    is_enabled: bool = True


class EndpointPatch(Input):
    url: Url | None = None
    subscriptions: Subscriptions | None = None
    description: Description | None = None
    is_enabled: bool | None = None


def changes(body: Input, nullable: str) -> Record:
    values = body.model_dump(exclude_unset=True)
    if not values or any(v is None and k != nullable for k, v in values.items()):
        raise error(422, "invalid_update")
    return values


def app_view(app: Application) -> Record:
    return {
        **fields(app, "name", "external_id", "is_active", "created_at", "updated_at"),
        "metadata": app.extra,
    }


async def save_app(session: AsyncSession, app: Application) -> Record:
    try:
        await session.flush()
    except IntegrityError as exc:
        if (
            getattr(getattr(exc.orig, "__cause__", None), "constraint_name", None)
            == "uq_application_external_id"
        ):
            raise error(409, "external_id_conflict") from None
        raise
    return app_view(app)


async def application(session: AsyncSession, wid: int, id: UUID, lock: bool = False) -> Application:
    query = select(Application).where(Application.workspace_id == wid, Application.public_id == id)
    return required(await session.scalar(query.with_for_update() if lock else query))


@router.post("/applications", status_code=201, response_model=api.Recipient)
async def register(
    body: AppCreate, wid: WorkspaceId, user: CurrentUser, session: Session
) -> Record:
    async with access(session, user, wid) as ws:
        app = Application(
            workspace_id=ws.id, name=body.name, external_id=body.external_id, extra=body.metadata
        )
        session.add(app)
        return await save_app(session, app)


@router.get("/applications", response_model=Page[api.Recipient])
async def applications(
    wid: WorkspaceId, user: CurrentUser, session: Session, page: Paging
) -> Record:
    async with access(session, user, wid) as ws:
        rows, info = await page_rows(
            session,
            select(Application).where(Application.workspace_id == ws.id),
            Application,
            page,
            f"apps/{wid}/{user.public_id}",
        )
        return {**info, "items": [app_view(r[0]) for r in rows]}


@router.get("/applications/{id}", response_model=api.Recipient)
async def get_app(id: UUID, wid: WorkspaceId, user: CurrentUser, session: Session) -> Record:
    async with access(session, user, wid) as ws:
        return app_view(await application(session, ws.id, id))


@router.patch("/applications/{id}", response_model=api.Recipient)
async def update_app(
    id: UUID, body: AppPatch, wid: WorkspaceId, user: CurrentUser, session: Session
) -> Record:
    async with access(session, user, wid) as ws:
        app = await application(session, ws.id, id, True)
        for k, v in changes(body, "external_id").items():
            setattr(app, "extra" if k == "metadata" else k, v)
        app.updated_at = datetime.now(UTC)
        return await save_app(session, app)


async def endpoint(
    session: AsyncSession, wid: int, id: UUID, lock: bool = False
) -> tuple[Endpoint, UUID]:
    query = (
        select(Endpoint, Application.public_id)
        .join(Application)
        .where(Endpoint.workspace_id == wid, Endpoint.public_id == id)
    )
    row = required(
        (await session.execute(query.with_for_update(of=Endpoint) if lock else query)).one_or_none()
    )
    return row[0], row[1]


async def views(session: AsyncSession, items: list[Endpoint], app_id: UUID) -> list[Record]:
    names: dict[int, list[str]] = defaultdict(list)
    for eid, name in await session.execute(
        select(Subscription.endpoint_id, Subscription.event_type)
        .where(Subscription.endpoint_id.in_([ep.id for ep in items]))
        .order_by(Subscription.event_type)
    ):
        names[eid].append(name)
    return [
        {
            **fields(ep, "url", "description", "is_enabled", "created_at", "updated_at"),
            "application_id": app_id,
            "subscriptions": names[ep.id],
        }
        for ep in items
    ]


async def subscribe(session: AsyncSession, ep: Endpoint, names: list[str]) -> None:
    if len(set(names)) != len(names):
        raise error(422, "duplicate_subscription")
    await session.execute(delete(Subscription).where(Subscription.endpoint_id == ep.id))
    session.add_all(Subscription(endpoint_id=ep.id, event_type=n) for n in names)
    await session.flush()


async def rotate(session: AsyncSession, ep: Endpoint, out: Outbound, response: Response) -> str:
    cipher = out.encryption()
    key = secrets.token_bytes(32)
    await session.execute(
        update(EndpointSecret)
        .where(EndpointSecret.endpoint_id == ep.id, EndpointSecret.revoked_at.is_(None))
        .values(revoked_at=func.now())
    )
    session.add(EndpointSecret(endpoint_id=ep.id, encrypted_secret=cipher.encrypt(key)))
    response.headers["Cache-Control"] = "no-store"
    return "whsec_" + base64.b64encode(key).decode()


@router.post("/applications/{id}/endpoints", status_code=201, response_model=api.IssuedEndpoint)
async def register_endpoint(
    id: UUID,
    body: EndpointCreate,
    wid: WorkspaceId,
    user: CurrentUser,
    session: Session,
    request: Request,
    response: Response,
) -> Record:
    out: Outbound = request.app.state.outbound
    async with access(session, user, wid) as ws:
        await application(session, ws.id, id)
    await out.check(body.url)
    async with access(session, user, wid) as ws:
        app = await application(session, ws.id, id, True)
        count = await session.scalar(
            select(func.count()).select_from(Endpoint).where(Endpoint.application_id == app.id)
        )
        if not app.is_active or (count or 0) >= out.settings.webhook_max_endpoints:
            raise error(409, "application_unavailable_or_full")
        ep = Endpoint(
            workspace_id=ws.id,
            application_id=app.id,
            url=body.url,
            description=body.description,
            is_enabled=body.is_enabled,
        )
        session.add(ep)
        await session.flush()
        await subscribe(session, ep, body.subscriptions)
        secret = await rotate(session, ep, out, response)
        return {**(await views(session, [ep], id))[0], "signing_secret": secret}


@router.get("/applications/{id}/endpoints", response_model=Page[api.Destination])
async def endpoints(
    id: UUID, wid: WorkspaceId, user: CurrentUser, session: Session, page: Paging
) -> Record:
    async with access(session, user, wid) as ws:
        app = await application(session, ws.id, id)
        query = select(Endpoint).where(
            Endpoint.workspace_id == ws.id, Endpoint.application_id == app.id
        )
        rows, info = await page_rows(
            session, query, Endpoint, page, f"endpoints/{wid}/{id}/{user.public_id}"
        )
        return {**info, "items": await views(session, [r[0] for r in rows], id)}


@router.get("/endpoints/{id}", response_model=api.Destination)
async def get_endpoint(id: UUID, wid: WorkspaceId, user: CurrentUser, session: Session) -> Record:
    async with access(session, user, wid) as ws:
        ep, aid = await endpoint(session, ws.id, id)
        return (await views(session, [ep], aid))[0]


@router.patch("/endpoints/{id}", response_model=api.IssuedEndpoint | api.Destination)
async def update_endpoint(
    id: UUID,
    body: EndpointPatch,
    wid: WorkspaceId,
    user: CurrentUser,
    session: Session,
    request: Request,
    response: Response,
) -> Record:
    values = changes(body, "description")
    out: Outbound = request.app.state.outbound
    if body.url:
        async with access(session, user, wid, owner=body.url is not None) as ws:
            await endpoint(session, ws.id, id)
        await out.check(body.url)
    async with access(session, user, wid, owner=body.url is not None) as ws:
        ep, aid = await endpoint(session, ws.id, id, True)
        extra = {}
        if body.url and body.url != ep.url:
            extra["signing_secret"] = await rotate(session, ep, out, response)
        if "subscriptions" in values:
            await subscribe(session, ep, values.pop("subscriptions"))
        for k, v in values.items():
            setattr(ep, k, v)
        ep.updated_at = datetime.now(UTC)
        return {**(await views(session, [ep], aid))[0], **extra}


@router.post("/endpoints/{id}/rotate-secret", response_model=api.Rotation)
async def rotate_key(
    id: UUID,
    wid: WorkspaceId,
    user: CurrentUser,
    session: Session,
    request: Request,
    response: Response,
) -> Record:
    async with access(session, user, wid, owner=True) as ws:
        ep, _ = await endpoint(session, ws.id, id, True)
        return {
            "id": id,
            "signing_secret": await rotate(session, ep, request.app.state.outbound, response),
        }
