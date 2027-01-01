"""Commit obligations before dispatch. A crash never implies receiver failure."""

import asyncio
import hashlib
import json
import re
import time
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import structlog
from cryptography.fernet import InvalidToken
from fastapi import APIRouter, Request, Response
from pydantic import Field
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from sluice.core.errors import problem_responses
from sluice.core.requests import BoundedRoute, error
from sluice.db.engine import Database
from sluice.db.transactions import transaction
from sluice.identity.dependencies import CurrentUser, Session
from sluice.webhooks import responses as api
from sluice.webhooks.common import (
    EventType,
    Input,
    Record,
    WorkspaceId,
    access,
    required,
)
from sluice.webhooks.credentials import Publisher, authenticate
from sluice.webhooks.models import (
    Application,
    Attempt,
    Delivery,
    DeliveryJob,
    Endpoint,
    EndpointSecret,
    Event,
    Subscription,
)
from sluice.webhooks.resources import application, endpoint
from sluice.webhooks.transport import Outbound, Outcome, destination_allowed

router = APIRouter(
    tags=["Direct delivery"], route_class=BoundedRoute, responses=problem_responses(429)
)


class Publication(Input):
    application_id: UUID
    type: EventType
    data: Record
    metadata: Record = Field(default_factory=dict)


class Replay(Input):
    reason: str = Field(min_length=1, max_length=255)


IDEMPOTENCY_PATTERN = re.compile(r"^[\x21-\x7e]{1,255}$")


def parse_idempotency_key(request: Request) -> str | None:
    """Validate optional Idempotency-Key header (printable ASCII, 1..255 chars)."""
    values = request.headers.getlist("idempotency-key")
    if not values:
        return None
    if len(values) > 1:
        raise error(422, "invalid_idempotency_key")
    key = values[0].strip()
    if not IDEMPOTENCY_PATTERN.fullmatch(key):
        raise error(422, "invalid_idempotency_key")
    return key


def canonical_request_hash(app_public_id: UUID, body: Publication) -> str:
    """Deterministic SHA-256 hash over semantic publication inputs (excludes generated IDs)."""
    canonical = json.dumps(
        {
            "application_id": str(app_public_id),
            "type": body.type,
            "data": body.data,
            "metadata": body.metadata,
        },
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
        allow_nan=False,
    ).encode("utf-8")
    return hashlib.sha256(canonical).hexdigest()


async def _existing_idempotent_view(
    session: AsyncSession,
    app: Application,
    idempotency_key: str,
    request_hash: str,
) -> Record | None:
    existing = await session.scalar(
        select(Event).where(
            Event.workspace_id == app.workspace_id,
            Event.application_id == app.id,
            Event.idempotency_key == idempotency_key,
        )
    )
    if existing is None:
        return None
    if existing.request_hash != request_hash:
        raise error(409, "idempotency_key_conflict")
    count = int(
        await session.scalar(
            select(func.count()).select_from(Delivery).where(Delivery.event_id == existing.id)
        )
        or 0
    )
    return {
        "id": existing.public_id,
        "application_id": app.public_id,
        "type": existing.event_type,
        "status": "accepted",
        "delivery_count": count,
        "created_at": existing.created_at,
    }


async def persist(
    session: AsyncSession,
    app: Application,
    body: Publication,
    out: Outbound,
    test: Endpoint | None = None,
    *,
    idempotency_key: str | None = None,
) -> tuple[Record, list[UUID], bool]:
    req_hash = canonical_request_hash(app.public_id, body) if idempotency_key is not None else None
    if idempotency_key is not None and req_hash is not None:
        replayed = await _existing_idempotent_view(session, app, idempotency_key, req_hash)
        if replayed is not None:
            return replayed, [], True
    if not app.is_active:
        raise error(409, "application_disabled")
    settings = out.settings
    if test:
        if not test.is_enabled:
            raise error(409, "endpoint_disabled")
        targets = [test]
    else:
        targets = list(
            await session.scalars(
                select(Endpoint)
                .join(Subscription)
                .where(
                    Endpoint.workspace_id == app.workspace_id,
                    Endpoint.application_id == app.id,
                    Endpoint.is_enabled,
                    Subscription.event_type == body.type,
                )
                .limit(settings.webhook_max_endpoints + 1)
            )
        )
    if len(targets) > settings.webhook_max_endpoints:
        raise error(409, "fanout_limit")
    eid = uuid4()
    raw = json.dumps(
        {"id": str(eid), "type": body.type, "data": body.data},
        ensure_ascii=False,
        separators=(",", ":"),
        allow_nan=False,
    ).encode()
    if len(raw) > settings.webhook_body_limit:
        raise error(413, "payload_too_large")
    out.admit()
    event = Event(
        public_id=eid,
        application_id=app.id,
        workspace_id=app.workspace_id,
        event_type=body.type,
        idempotency_key=idempotency_key,
        request_hash=req_hash,
        payload=body.data,
        extra=body.metadata,
        body=raw,
        synthetic=test is not None,
    )
    if idempotency_key is not None and req_hash is not None:
        try:
            async with session.begin_nested():
                session.add(event)
                await session.flush()
        except IntegrityError as exc:
            constraint = getattr(getattr(exc.orig, "__cause__", None), "constraint_name", None)
            if constraint != "uq_event_idempotency":
                raise
            replayed = await _existing_idempotent_view(session, app, idempotency_key, req_hash)
            if replayed is not None:
                return replayed, [], True
            raise
    else:
        session.add(event)
        await session.flush()
    deliveries = [
        Delivery(
            application_id=app.id,
            workspace_id=app.workspace_id,
            event_id=event.id,
            endpoint_id=ep.id,
            destination=ep.url,
        )
        for ep in targets
    ]
    session.add_all(deliveries)
    await session.flush()
    if test is None and settings.webhook_delivery_mode == "worker" and deliveries:
        db_now = await session.scalar(select(func.now()))
        assert db_now is not None
        expires_at = db_now + timedelta(seconds=settings.webhook_max_age_seconds)
        session.add_all(
            DeliveryJob(
                workspace_id=app.workspace_id,
                application_id=app.id,
                delivery_id=d.id,
                endpoint_id=d.endpoint_id,
                attempt_limit=settings.webhook_max_attempts,
                next_run_at=db_now,
                expires_at=expires_at,
            )
            for d in deliveries
        )
        await session.flush()
    return (
        {
            "id": eid,
            "application_id": app.public_id,
            "type": body.type,
            "status": "accepted",
            "delivery_count": len(deliveries),
            "created_at": event.created_at,
        },
        [d.public_id for d in deliveries],
        False,
    )


async def claim(
    session: AsyncSession,
    wid: int,
    uid: UUID,
    out: Outbound,
    actor: int | None = None,
    reason: str | None = None,
) -> tuple[Delivery, Attempt, bytes, bytes] | None:
    # Lock order matches queue.py: DeliveryJob first, then Delivery (prevents deadlocks).
    delivery_id = required(
        await session.scalar(
            select(Delivery.id).where(Delivery.workspace_id == wid, Delivery.public_id == uid)
        )
    )
    job: DeliveryJob | None = await session.scalar(
        select(DeliveryJob)
        .where(DeliveryJob.workspace_id == wid, DeliveryJob.delivery_id == delivery_id)
        .with_for_update()
    )
    if job is not None and job.status in {"queued", "leased"}:
        raise error(409, "delivery_ineligible")
    query = (
        select(Delivery, Endpoint, Event.body, Application.is_active)
        .select_from(Delivery)
        .join(Endpoint, Endpoint.id == Delivery.endpoint_id)
        .join(Event, Event.id == Delivery.event_id)
        .join(Application, Application.id == Delivery.application_id)
        .where(Delivery.workspace_id == wid, Delivery.id == delivery_id)
        .with_for_update(of=Delivery)
    )
    delivery, ep, raw, active = required((await session.execute(query)).one_or_none())
    allowed = {"failed", "unknown"} if actor else {"pending"}
    if delivery.status not in allowed:
        raise error(409, "delivery_ineligible")
    secret = await session.scalar(
        select(EndpointSecret).where(
            EndpointSecret.endpoint_id == ep.id,
            EndpointSecret.revoked_at.is_(None),
            or_(EndpointSecret.expires_at.is_(None), EndpointSecret.expires_at > func.now()),
        )
    )
    key = None
    if (
        active
        and ep.is_enabled
        and delivery.destination == ep.url
        and destination_allowed(ep.url, out.settings.webhook_destinations)
        and secret
        and out.cipher
    ):
        try:
            key = out.cipher.decrypt(secret.encrypted_secret)
        except InvalidToken:
            pass
    now = datetime.now(UTC)
    if key is None:
        if actor:
            raise error(409, "destination_ineligible")
        delivery.status = "failed"
        delivery.updated_at = now
        return None
    delivery.status = "delivering"
    delivery.attempt_count += 1
    delivery.last_attempt_at = delivery.updated_at = now
    if actor is not None and job is not None:
        job.status = "leased"
        job.generation += 1
        job.attempts_used += 1
        job.lease_owner = "manual-replay"
        job.lease_token = uuid4()
        job.lease_expires_at = now + timedelta(seconds=60)
        job.quarantined_at = None
        job.quarantine_reason = None
        job.updated_at = now
    attempt = Attempt(
        delivery_id=delivery.id,
        attempt_number=delivery.attempt_count,
        started_at=now,
        replayed_by=actor,
        reason=reason,
    )
    session.add(attempt)
    await session.flush()
    return delivery, attempt, raw, key


async def transmit(
    db: Database, out: Outbound, d: Delivery, attempt: Attempt, raw: bytes, key: bytes
) -> Record:

    start = time.monotonic()
    stamp = datetime.now(UTC).replace(microsecond=0)
    try:
        result = await out.send(d.destination, d.public_id, raw, key, stamp)
    except Exception:
        result = Outcome("unknown", failure="transport_error")
    duration = int(1000 * (time.monotonic() - start))
    finish = datetime.now(UTC)
    async with db.sessions.begin() as session:
        current = required(
            await session.scalar(
                select(Delivery)
                .where(
                    Delivery.workspace_id == d.workspace_id,
                    Delivery.id == d.id,
                    Delivery.attempt_count == attempt.attempt_number,
                    Delivery.status == "delivering",
                )
                .with_for_update()
            )
        )
        row = required(await session.get(Attempt, attempt.id))
        row.status = current.status = result.status
        row.signed_at = stamp
        row.error_type = result.failure
        row.response_status_code = result.code
        row.duration_ms = duration
        row.finished_at = current.updated_at = finish
        if result.status == "delivered":
            current.delivered_at = finish
            current.next_retry_at = None
        job = await session.scalar(
            select(DeliveryJob)
            .where(
                DeliveryJob.workspace_id == d.workspace_id,
                DeliveryJob.delivery_id == d.id,
                DeliveryJob.status == "leased",
                DeliveryJob.lease_owner == "manual-replay",
            )
            .with_for_update()
        )
        if job is not None:
            job.lease_owner = None
            job.lease_token = None
            job.lease_expires_at = None
            job.updated_at = finish
            if result.status == "delivered":
                job.status = "succeeded"
                job.last_error_code = None
                job.quarantined_at = None
                job.quarantine_reason = None
            else:
                reason = result.failure or "manual_replay_failed"
                job.status = "quarantined"
                job.last_error_code = f"http_{result.code}" if result.code else reason
                job.quarantined_at = finish
                job.quarantine_reason = reason
    return {"id": d.public_id, "status": result.status, "attempt_number": attempt.attempt_number}


async def dispatch(request: Request, wid: int, ids: list[UUID]) -> None:
    db: Database = request.app.state.database
    out: Outbound = request.app.state.outbound
    pending = iter(ids)

    async def worker() -> None:
        for uid in pending:
            try:
                async with out.slots:
                    async with db.sessions.begin() as session:
                        job = await claim(session, wid, uid, out)
                    if job:
                        await transmit(db, out, *job)
            except Exception as exc:
                # Acceptance already committed. Preserve pending or processing for inspection.
                structlog.get_logger("sluice.delivery").error(
                    "delivery.interrupted", exception_type=type(exc).__name__
                )

    try:
        async with asyncio.timeout(30), asyncio.TaskGroup() as group:
            for _ in range(min(len(ids), out.settings.webhook_concurrency)):
                group.create_task(worker())
    except TimeoutError:
        structlog.get_logger("sluice.delivery").warning("delivery.deadline")


@router.post("/events", status_code=201, response_model=api.Accepted)
async def publish(
    body: Publication,
    credentials: Publisher,
    session: Session,
    request: Request,
    response: Response,
) -> Record:
    out: Outbound = request.app.state.outbound
    worker_mode = out.settings.webhook_delivery_mode == "worker"
    async with transaction(session):
        key = await authenticate(session, credentials, request, allow_idempotency=worker_mode)
        idem_key = parse_idempotency_key(request) if worker_mode else None
        app = await application(session, key.workspace_id, body.application_id)
        view, ids, replayed = await persist(session, app, body, out, idempotency_key=idem_key)
    response.headers["Location"] = f"{request.url.path}/{view['id']}"
    if replayed:
        response.headers["Idempotency-Replayed"] = "true"
    elif not worker_mode:
        await dispatch(request, key.workspace_id, ids)
    return view


@router.post("/endpoints/{id}/test", status_code=201, response_model=api.Accepted)
async def test_endpoint(
    id: UUID,
    wid: WorkspaceId,
    user: CurrentUser,
    session: Session,
    request: Request,
    response: Response,
) -> Record:
    out: Outbound = request.app.state.outbound
    async with access(session, user, wid) as ws:
        ep, aid = await endpoint(session, ws.id, id)
        app = await application(session, ws.id, aid)
        body = Publication(application_id=aid, type="sluice.test", data={"synthetic": True})
        view, ids, _ = await persist(session, app, body, out, ep)
    response.headers["Location"] = f"{out.settings.api_prefix}/events/{view['id']}"
    await dispatch(request, ws.id, ids)
    return view


@router.post("/deliveries/{id}/replay", response_model=api.ReplayResult)
async def replay(
    id: UUID,
    wid: WorkspaceId,
    user: CurrentUser,
    session: Session,
    request: Request,
    body: Replay | None = None,
) -> Record:
    out: Outbound = request.app.state.outbound
    async with access(session, user, wid, owner=True) as ws:
        delivery_id, status, number, destination = required(
            (
                await session.execute(
                    select(
                        Delivery.id, Delivery.status, Delivery.attempt_count, Delivery.destination
                    ).where(Delivery.workspace_id == ws.id, Delivery.public_id == id)
                )
            ).one_or_none()
        )
        if status not in {"failed", "unknown"}:
            raise error(409, "delivery_ineligible")
        job_status = await session.scalar(
            select(DeliveryJob.status).where(
                DeliveryJob.workspace_id == ws.id, DeliveryJob.delivery_id == delivery_id
            )
        )
        if job_status in {"queued", "leased"}:
            raise error(409, "delivery_ineligible")
        previous = await session.scalar(
            select(Attempt.signed_at).where(
                Attempt.delivery_id == delivery_id, Attempt.attempt_number == number
            )
        )
    out.admit()
    await out.check(destination)
    # Standard Webhooks timestamps have second precision. Wait outside any transaction.
    if previous:
        delay = previous.timestamp() + 1 - time.time()
        if delay > 1:
            raise error(409, "clock_out_of_sync")
        if delay > 0:
            await asyncio.sleep(delay)
    try:
        async with asyncio.timeout(30), out.slots:
            async with access(session, user, wid, owner=True) as ws:
                job = required(
                    await claim(session, ws.id, id, out, user.id, body.reason if body else "manual")
                )
                if job[1].attempt_number != number + 1:
                    raise error(409, "delivery_ineligible")
            return await transmit(request.app.state.database, out, *job)
    except TimeoutError:
        raise error(503, "replay_deadline") from None
