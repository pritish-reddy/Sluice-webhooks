"""Tenant-scoped history and bounded dashboard aggregates."""

from datetime import UTC, datetime, timedelta
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import AwareDatetime
from sqlalchemy import Select, func, select
from sqlalchemy.orm import defer

from sluice.core.requests import error
from sluice.identity.dependencies import CurrentUser, Session
from sluice.webhooks import responses as api
from sluice.webhooks.common import Record, WorkspaceId, access, fields, page_rows, required
from sluice.webhooks.models import Application, Attempt, Delivery, Endpoint, Event
from sluice.workspaces.router import Paging
from sluice.workspaces.schemas import Page

router = APIRouter(tags=["History"])


class Filters:
    def __init__(
        self,
        application_id: UUID | None = None,
        endpoint_id: UUID | None = None,
        type: str | None = None,
        status: api.State | None = None,
        since: AwareDatetime | None = None,
        until: AwareDatetime | None = None,
    ):
        self.application_id = application_id
        self.endpoint_id = endpoint_id
        self.event_type = type
        self.status = status
        self.since = since
        self.until = until
        if since and until and since >= until:
            raise error(422, "invalid_time_window")

    def apply(
        self, query: Select[Delivery, UUID, UUID, UUID, str]
    ) -> Select[Delivery, UUID, UUID, UUID, str]:
        if self.application_id:
            query = query.where(Application.public_id == self.application_id)
        if self.endpoint_id:
            query = query.where(Endpoint.public_id == self.endpoint_id)
        if self.status:
            query = query.where(Delivery.status == self.status)
        if self.event_type:
            query = query.where(Event.event_type == self.event_type)
        if self.since:
            query = query.where(Delivery.created_at >= self.since)
        if self.until:
            query = query.where(Delivery.created_at < self.until)
        return query


Filtering = Annotated[Filters, Depends()]


def event_query(wid: int) -> Select[Event, UUID]:
    return select(Event, Application.public_id).join(Application).where(Event.workspace_id == wid)


def delivery_query(wid: int) -> Select[Delivery, UUID, UUID, UUID, str]:
    return (
        select(
            Delivery, Application.public_id, Endpoint.public_id, Event.public_id, Event.event_type
        )
        .select_from(Delivery)
        .join(Application, Application.id == Delivery.application_id)
        .join(Endpoint, Endpoint.id == Delivery.endpoint_id)
        .join(Event, Event.id == Delivery.event_id)
        .where(Delivery.workspace_id == wid)
    )


def event_view(e: Event, application_id: UUID) -> Record:
    return {
        **fields(e, "created_at", "synthetic"),
        "application_id": application_id,
        "type": e.event_type,
    }


def delivery_view(d: Delivery, aid: UUID, epid: UUID, eid: UUID, event_type: str) -> Record:
    return {
        **fields(
            d,
            "status",
            "attempt_count",
            "last_attempt_at",
            "delivered_at",
            "created_at",
            "updated_at",
        ),
        "application_id": aid,
        "endpoint_id": epid,
        "event_id": eid,
        "type": event_type,
    }


@router.get("/events", response_model=Page[api.EventSummary])
async def events(
    wid: WorkspaceId, user: CurrentUser, session: Session, page: Paging, filters: Filtering
) -> Record:
    async with access(session, user, wid) as ws:
        query = event_query(ws.id).options(
            defer(Event.payload), defer(Event.extra), defer(Event.body)
        )
        if filters.application_id:
            query = query.where(Application.public_id == filters.application_id)
        if filters.event_type:
            query = query.where(Event.event_type == filters.event_type)
        if filters.since:
            query = query.where(Event.created_at >= filters.since)
        if filters.until:
            query = query.where(Event.created_at < filters.until)
        if filters.endpoint_id or filters.status:
            query = query.where(
                Event.id.in_(
                    filters.apply(delivery_query(ws.id))
                    .with_only_columns(Delivery.event_id)
                    .correlate(None)
                )
            )
        rows, info = await page_rows(
            session, query, Event, page, f"events/{wid}/{user.public_id}/{vars(filters)!r}"
        )
        return {**info, "items": [event_view(*row) for row in rows]}


@router.get("/events/{id}", response_model=api.EventDetail)
async def event_detail(id: UUID, wid: WorkspaceId, user: CurrentUser, session: Session) -> Record:
    async with access(session, user, wid) as ws:
        e, aid = required(
            (await session.execute(event_query(ws.id).where(Event.public_id == id))).one_or_none()
        )
        return {**event_view(e, aid), "data": e.payload, "metadata": e.extra}


@router.get("/deliveries", response_model=Page[api.DeliveryInfo])
@router.get("/events/{id}/deliveries", response_model=Page[api.DeliveryInfo])
async def deliveries(
    wid: WorkspaceId,
    user: CurrentUser,
    session: Session,
    page: Paging,
    filters: Filtering,
    id: UUID | None = None,
) -> Record:
    async with access(session, user, wid) as ws:
        query = filters.apply(delivery_query(ws.id))
        if id:
            eid = required(
                await session.scalar(
                    select(Event.id).where(Event.public_id == id, Event.workspace_id == ws.id)
                )
            )
            query = query.where(Delivery.event_id == eid)
        rows, info = await page_rows(
            session,
            query,
            Delivery,
            page,
            f"deliveries/{wid}/{user.public_id}/{id}/{vars(filters)!r}",
        )
        return {**info, "items": [delivery_view(*row) for row in rows]}


@router.get("/deliveries/{id}", response_model=api.DeliveryInfo)
async def delivery_detail(
    id: UUID, wid: WorkspaceId, user: CurrentUser, session: Session
) -> Record:
    async with access(session, user, wid) as ws:
        row = required(
            (
                await session.execute(delivery_query(ws.id).where(Delivery.public_id == id))
            ).one_or_none()
        )
        return delivery_view(*row)


@router.get("/deliveries/{id}/attempts", response_model=Page[api.AttemptInfo])
async def attempts(
    id: UUID, wid: WorkspaceId, user: CurrentUser, session: Session, page: Paging
) -> Record:
    async with access(session, user, wid) as ws:
        did = required(
            await session.scalar(
                select(Delivery.id).where(Delivery.workspace_id == ws.id, Delivery.public_id == id)
            )
        )
        query = select(Attempt).where(Attempt.delivery_id == did)
        scope = f"attempts/{wid}/{user.public_id}/{id}"
        if pos := page.after(scope):
            previous = required(
                await session.scalar(
                    select(Attempt.attempt_number).where(
                        Attempt.delivery_id == did, Attempt.public_id == pos[1]
                    )
                )
            )
            query = query.where(Attempt.attempt_number > previous)
        rows = list(
            await session.scalars(query.order_by(Attempt.attempt_number).limit(page.limit + 1))
        )
        more = len(rows) > page.limit
        items = rows[: page.limit]
        cursor = page.encode(scope, items[-1].started_at, items[-1].public_id) if more else None
        return {
            "has_more": more,
            "next_cursor": cursor,
            "items": [
                fields(
                    a,
                    "attempt_number",
                    "status",
                    "response_status_code",
                    "error_type",
                    "duration_ms",
                    "started_at",
                    "finished_at",
                    "signed_at",
                    "reason",
                )
                for a in items
            ],
        }


@router.get("/overview", response_model=api.Overview)
async def overview(
    wid: WorkspaceId,
    user: CurrentUser,
    session: Session,
    days: Annotated[int, Query(ge=1, le=90)] = 7,
) -> Record:
    start = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(
        days=days - 1
    )
    async with access(session, user, wid) as ws:
        event_scope = (Event.workspace_id == ws.id, Event.created_at >= start)
        scope = (Delivery.workspace_id == ws.id, Delivery.created_at >= start)
        day = func.date_trunc("day", func.timezone("UTC", Delivery.created_at))
        series = []
        for bucket, count, success, failed in await session.execute(
            select(
                day,
                func.count(),
                func.count().filter(Delivery.status == "delivered"),
                func.count().filter(Delivery.status == "failed"),
            )
            .where(*scope)
            .group_by(day)
            .order_by(day)
        ):
            series.append(
                {
                    "date": bucket.date(),
                    "deliveries": count,
                    "successful": success,
                    "failed": failed,
                }
            )
        total = sum(r["deliveries"] for r in series)
        ok = sum(r["successful"] for r in series)
        failures = sum(r["failed"] for r in series)
        avg, maximum = (
            await session.execute(
                select(func.avg(Attempt.duration_ms), func.max(Attempt.duration_ms))
                .join(Delivery)
                .where(*scope)
            )
        ).one()
        recent = await session.execute(
            event_query(ws.id)
            .where(*event_scope)
            .options(defer(Event.payload), defer(Event.extra), defer(Event.body))
            .order_by(Event.created_at.desc(), Event.public_id.desc())
            .limit(5)
        )
        errors = await session.execute(
            delivery_query(ws.id)
            .where(*scope, Delivery.status == "failed")
            .order_by(Delivery.created_at.desc(), Delivery.public_id.desc())
            .limit(5)
        )
        return {
            "since": start,
            "total_events": await session.scalar(
                select(func.count()).select_from(Event).where(*event_scope)
            ),
            "total_deliveries": total,
            "successful": ok,
            "failed": failures,
            "incomplete": total - ok - failures,
            "success_rate": ok / total if total else None,
            "average_duration_ms": float(avg) if avg is not None else None,
            "max_duration_ms": maximum,
            "recent_events": [event_view(*row) for row in recent],
            "recent_failures": [delivery_view(*row) for row in errors],
            "series": series,
        }
