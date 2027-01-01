"""Transactional PostgreSQL queue operations for durable delivery workers.

Lock order invariant (shared with delivery.py): always lock DeliveryJob before Delivery.
All functions commit or release database sessions before any outbound HTTP I/O.
"""

from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Literal
from uuid import UUID, uuid4

import structlog
from cryptography.fernet import InvalidToken
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from sluice.db.engine import Database
from sluice.webhooks.models import (
    Application,
    Attempt,
    Delivery,
    DeliveryJob,
    Endpoint,
    EndpointSecret,
    Event,
)
from sluice.webhooks.transport import Outbound, Outcome, destination_allowed

logger = structlog.get_logger("sluice.queue")


@dataclass(frozen=True)
class ClaimedJob:
    job_id: int
    workspace_id: int
    application_id: int
    delivery_id: int
    delivery_public_id: UUID
    endpoint_id: int
    destination: str
    body: bytes
    signing_key: bytes
    attempt_id: int
    attempt_number: int
    attempt_limit: int
    generation: int
    lease_token: UUID
    expires_at: datetime
    previous_signed_at: datetime | None


@dataclass(frozen=True)
class FinalizeDecision:
    action: Literal["succeed", "retry", "quarantine"]
    next_run_at: datetime | None = None
    reason: str | None = None
    error_code: str | None = None


def _default_decision(outcome: Outcome) -> FinalizeDecision:
    if outcome.status == "delivered":
        return FinalizeDecision(action="succeed")
    reason = outcome.failure or "delivery_failed"
    code = f"http_{outcome.code}" if outcome.code is not None else reason
    return FinalizeDecision(action="quarantine", reason=reason, error_code=code)


async def _load_signing_key(
    session: AsyncSession,
    delivery: Delivery,
    ep: Endpoint,
    active: bool,
    out: Outbound,
) -> tuple[bytes | None, str | None]:
    if not active:
        return None, "application_disabled"
    if not ep.is_enabled:
        return None, "endpoint_disabled"
    if delivery.destination != ep.url:
        return None, "destination_changed"
    if not destination_allowed(ep.url, out.settings.webhook_destinations):
        return None, "destination_blocked"
    if out.cipher is None:
        return None, "encryption_unavailable"
    secret = await session.scalar(
        select(EndpointSecret).where(
            EndpointSecret.endpoint_id == ep.id,
            EndpointSecret.revoked_at.is_(None),
            or_(EndpointSecret.expires_at.is_(None), EndpointSecret.expires_at > func.now()),
        )
    )
    if secret is None:
        return None, "secret_unavailable"
    try:
        return out.cipher.decrypt(secret.encrypted_secret), None
    except InvalidToken:
        return None, "secret_decrypt_failed"


async def claim_due_jobs(
    db: Database,
    out: Outbound,
    *,
    worker_id: str,
    batch_size: int,
    lease_seconds: float,
) -> list[ClaimedJob]:
    """Claim due queued jobs atomically with FOR UPDATE SKIP LOCKED.

    Commits before returning so no database connection is held during outbound I/O.
    """
    claimed: list[ClaimedJob] = []
    async with db.sessions.begin() as session:
        db_now = await session.scalar(select(func.now()))
        assert db_now is not None
        jobs = list(
            await session.scalars(
                select(DeliveryJob)
                .where(
                    DeliveryJob.status == "queued",
                    DeliveryJob.next_run_at <= db_now,
                )
                .order_by(DeliveryJob.next_run_at.asc(), DeliveryJob.id.asc())
                .limit(batch_size)
                .with_for_update(skip_locked=True)
            )
        )
        for job in jobs:
            row = (
                await session.execute(
                    select(Delivery, Endpoint, Event.body, Application.is_active)
                    .select_from(Delivery)
                    .join(Endpoint, Endpoint.id == Delivery.endpoint_id)
                    .join(Event, Event.id == Delivery.event_id)
                    .join(Application, Application.id == Delivery.application_id)
                    .where(
                        Delivery.workspace_id == job.workspace_id,
                        Delivery.id == job.delivery_id,
                    )
                    .with_for_update(of=Delivery)
                )
            ).one_or_none()
            if row is None:
                job.status = "cancelled"
                job.last_error_code = "delivery_missing"
                job.updated_at = db_now
                continue
            delivery, ep, raw, active = row

            if delivery.status == "delivered":
                job.status = "succeeded"
                job.last_error_code = None
                job.quarantined_at = None
                job.quarantine_reason = None
                job.updated_at = db_now
                continue
            if delivery.status == "delivering":
                job.status = "quarantined"
                job.quarantined_at = db_now
                job.quarantine_reason = "delivery_in_flight"
                job.last_error_code = "delivery_in_flight"
                job.updated_at = db_now
                continue

            if job.expires_at <= db_now:
                job.status = "quarantined"
                job.quarantined_at = db_now
                job.quarantine_reason = "max_age_exceeded"
                job.last_error_code = "max_age_exceeded"
                job.updated_at = db_now
                if delivery.status == "pending":
                    delivery.status = "failed"
                delivery.next_retry_at = None
                delivery.updated_at = db_now
                logger.info(
                    "job.quarantined",
                    delivery_id=str(delivery.public_id),
                    worker_id=worker_id,
                    reason="max_age_exceeded",
                )
                continue

            if job.attempts_used >= job.attempt_limit:
                job.status = "quarantined"
                job.quarantined_at = db_now
                job.quarantine_reason = "retry_budget_exhausted"
                job.last_error_code = "retry_budget_exhausted"
                job.updated_at = db_now
                if delivery.status == "pending":
                    delivery.status = "failed"
                delivery.next_retry_at = None
                delivery.updated_at = db_now
                continue

            key, refusal = await _load_signing_key(session, delivery, ep, active, out)
            if key is None:
                job.status = "quarantined"
                job.quarantined_at = db_now
                job.quarantine_reason = refusal
                job.last_error_code = refusal
                job.updated_at = db_now
                delivery.status = "failed"
                delivery.next_retry_at = None
                delivery.updated_at = db_now
                logger.info(
                    "job.quarantined",
                    delivery_id=str(delivery.public_id),
                    worker_id=worker_id,
                    reason=refusal,
                )
                continue

            previous_signed_at = await session.scalar(
                select(Attempt.signed_at).where(
                    Attempt.delivery_id == delivery.id,
                    Attempt.attempt_number == delivery.attempt_count,
                )
            )
            token = uuid4()
            job.status = "leased"
            job.generation += 1
            job.attempts_used += 1
            job.lease_owner = worker_id
            job.lease_token = token
            job.lease_expires_at = db_now + timedelta(seconds=lease_seconds)
            job.updated_at = db_now

            delivery.status = "delivering"
            delivery.attempt_count += 1
            delivery.next_retry_at = None
            delivery.last_attempt_at = db_now
            delivery.updated_at = db_now

            attempt = Attempt(
                delivery_id=delivery.id,
                attempt_number=delivery.attempt_count,
                started_at=db_now,
                reason="worker",
            )
            session.add(attempt)
            await session.flush()

            claimed.append(
                ClaimedJob(
                    job_id=job.id,
                    workspace_id=job.workspace_id,
                    application_id=job.application_id,
                    delivery_id=delivery.id,
                    delivery_public_id=delivery.public_id,
                    endpoint_id=job.endpoint_id,
                    destination=delivery.destination,
                    body=raw,
                    signing_key=key,
                    attempt_id=attempt.id,
                    attempt_number=attempt.attempt_number,
                    attempt_limit=job.attempt_limit,
                    generation=job.generation,
                    lease_token=token,
                    expires_at=job.expires_at,
                    previous_signed_at=previous_signed_at,
                )
            )
    return claimed


async def renew_lease(
    db: Database,
    *,
    job_id: int,
    lease_token: UUID,
    generation: int,
    lease_seconds: float,
) -> bool:
    """Extend an active lease only if token and generation still match."""
    async with db.sessions.begin() as session:
        db_now = await session.scalar(select(func.now()))
        assert db_now is not None
        job = await session.scalar(
            select(DeliveryJob)
            .where(
                DeliveryJob.id == job_id,
                DeliveryJob.status == "leased",
                DeliveryJob.lease_token == lease_token,
                DeliveryJob.generation == generation,
            )
            .with_for_update()
        )
        if job is None:
            return False
        job.lease_expires_at = db_now + timedelta(seconds=lease_seconds)
        job.updated_at = db_now
        return True


async def finalize_job(
    db: Database,
    claimed: ClaimedJob,
    outcome: Outcome,
    *,
    signed_at: datetime,
    duration_ms: int,
    decision: FinalizeDecision | None = None,
) -> bool:
    """Commit attempt result and next job state, fenced by lease token and generation.

    Returns False if the claim was already recovered or superseded (stale completion).
    """
    chosen = decision or _default_decision(outcome)
    async with db.sessions.begin() as session:
        db_now = await session.scalar(select(func.now()))
        assert db_now is not None
        job = await session.scalar(
            select(DeliveryJob)
            .where(
                DeliveryJob.id == claimed.job_id,
                DeliveryJob.status == "leased",
                DeliveryJob.lease_token == claimed.lease_token,
                DeliveryJob.generation == claimed.generation,
            )
            .with_for_update()
        )
        if job is None:
            logger.warning(
                "worker.stale_completion",
                delivery_id=str(claimed.delivery_public_id),
                attempt_number=claimed.attempt_number,
                generation=claimed.generation,
            )
            return False

        delivery = await session.scalar(
            select(Delivery)
            .where(
                Delivery.workspace_id == claimed.workspace_id,
                Delivery.id == claimed.delivery_id,
            )
            .with_for_update()
        )
        attempt = await session.get(Attempt, claimed.attempt_id)

        if attempt is not None and attempt.status == "processing":
            attempt.status = outcome.status
            attempt.signed_at = signed_at
            attempt.error_type = outcome.failure
            attempt.response_status_code = outcome.code
            attempt.duration_ms = max(0, duration_ms)
            attempt.finished_at = db_now

        job.lease_owner = None
        job.lease_token = None
        job.lease_expires_at = None
        job.updated_at = db_now

        if delivery is not None:
            delivery.status = outcome.status
            delivery.updated_at = db_now

        if chosen.action == "succeed":
            job.status = "succeeded"
            job.last_error_code = None
            job.quarantined_at = None
            job.quarantine_reason = None
            if delivery is not None:
                delivery.delivered_at = db_now
                delivery.next_retry_at = None
        elif chosen.action == "retry" and chosen.next_run_at is not None:
            job.status = "queued"
            job.next_run_at = chosen.next_run_at
            job.last_error_code = chosen.error_code
            job.quarantined_at = None
            job.quarantine_reason = None
            if delivery is not None:
                delivery.next_retry_at = chosen.next_run_at
        else:
            job.status = "quarantined"
            job.quarantined_at = db_now
            job.quarantine_reason = chosen.reason or outcome.failure or "delivery_failed"
            job.last_error_code = chosen.error_code or job.quarantine_reason
            if delivery is not None:
                delivery.next_retry_at = None
        return True


async def recover_expired_leases(db: Database, *, batch_size: int = 50) -> int:
    """Recover crashed or stalled worker claims conservatively as unknown + quarantined.

    A recovered stale claim may already have executed at the receiver, so we preserve
    unfinished attempt evidence and do NOT blindly auto-retry it.
    """
    recovered = 0
    async with db.sessions.begin() as session:
        db_now = await session.scalar(select(func.now()))
        assert db_now is not None
        expired = list(
            await session.scalars(
                select(DeliveryJob)
                .where(
                    DeliveryJob.status == "leased",
                    DeliveryJob.lease_expires_at <= db_now,
                )
                .order_by(DeliveryJob.lease_expires_at.asc(), DeliveryJob.id.asc())
                .limit(batch_size)
                .with_for_update(skip_locked=True)
            )
        )
        for job in expired:
            delivery = await session.scalar(
                select(Delivery)
                .where(
                    Delivery.workspace_id == job.workspace_id,
                    Delivery.id == job.delivery_id,
                )
                .with_for_update()
            )
            processing_attempts = list(
                await session.scalars(
                    select(Attempt).where(
                        Attempt.delivery_id == job.delivery_id,
                        Attempt.status == "processing",
                    )
                )
            )
            for attempt in processing_attempts:
                attempt.status = "unknown"
                attempt.error_type = "lease_expired"
                attempt.finished_at = db_now
            if delivery is not None and delivery.status == "delivering":
                delivery.status = "unknown"
                delivery.next_retry_at = None
                delivery.updated_at = db_now

            previous_owner = job.lease_owner
            job.status = "quarantined"
            job.lease_owner = None
            job.lease_token = None
            job.lease_expires_at = None
            job.quarantined_at = db_now
            job.quarantine_reason = "lease_expired"
            job.last_error_code = "lease_expired"
            job.updated_at = db_now
            recovered += 1
            logger.warning(
                "worker.lease_recovered",
                delivery_id=str(delivery.public_id) if delivery is not None else None,
                previous_owner=previous_owner,
                generation=job.generation,
            )
    return recovered


class RedriveError(Exception):
    """Safe domain error raised when a job cannot be redriven."""


async def redrive_job(
    db: Database,
    out: Outbound,
    *,
    workspace_public_id: UUID,
    delivery_public_id: UUID,
    reason: str,
    actor_user_id: int | None = None,
    extra_attempts: int = 1,
    max_age_seconds: int = 86400,
) -> UUID:
    """Re-queue a quarantined delivery job with fresh execution ownership and history intact.

    Preserves the same delivery UUID and all prior attempts. Rejects queued, leased,
    succeeded or policy-ineligible destinations.
    """
    clean_reason = reason.strip()
    if not clean_reason or len(clean_reason) > 255:
        raise RedriveError("invalid_reason")
    if extra_attempts < 1 or extra_attempts > 10:
        raise RedriveError("invalid_extra_attempts")

    from sluice.workspaces.models import Workspace

    async with db.sessions.begin() as session:
        db_now = await session.scalar(select(func.now()))
        assert db_now is not None
        workspace_id = await session.scalar(
            select(Workspace.id).where(Workspace.public_id == workspace_public_id)
        )
        if workspace_id is None:
            raise RedriveError("workspace_not_found")
        delivery_id = await session.scalar(
            select(Delivery.id).where(
                Delivery.workspace_id == workspace_id,
                Delivery.public_id == delivery_public_id,
            )
        )
        if delivery_id is None:
            raise RedriveError("delivery_not_found")

        # Shared lock order: DeliveryJob first, then Delivery.
        job = await session.scalar(
            select(DeliveryJob)
            .where(
                DeliveryJob.workspace_id == workspace_id,
                DeliveryJob.delivery_id == delivery_id,
            )
            .with_for_update()
        )
        if job is None:
            raise RedriveError("job_not_found")
        if job.status != "quarantined":
            raise RedriveError("job_not_quarantined")

        row = (
            await session.execute(
                select(Delivery, Endpoint, Application.is_active)
                .select_from(Delivery)
                .join(Endpoint, Endpoint.id == Delivery.endpoint_id)
                .join(Application, Application.id == Delivery.application_id)
                .where(
                    Delivery.workspace_id == workspace_id,
                    Delivery.id == delivery_id,
                )
                .with_for_update(of=Delivery)
            )
        ).one_or_none()
        if row is None:
            raise RedriveError("delivery_not_found")
        delivery, ep, active = row
        if delivery.status not in {"failed", "unknown"}:
            raise RedriveError("delivery_ineligible")
        key, refusal = await _load_signing_key(session, delivery, ep, active, out)
        if key is None:
            raise RedriveError(refusal or "destination_ineligible")

        job.status = "queued"
        job.generation += 1
        job.attempt_limit = job.attempts_used + extra_attempts
        job.next_run_at = db_now
        job.expires_at = db_now + timedelta(seconds=max_age_seconds)
        job.quarantined_at = None
        job.quarantine_reason = None
        job.last_error_code = None
        job.redrive_count += 1
        job.last_redriven_at = db_now
        job.last_redriven_by = actor_user_id
        job.last_redrive_reason = clean_reason
        job.updated_at = db_now

        delivery.next_retry_at = db_now
        delivery.updated_at = db_now

        logger.info(
            "job.redriven",
            delivery_id=str(delivery.public_id),
            generation=job.generation,
            redrive_count=job.redrive_count,
            extra_attempts=extra_attempts,
            actor_user_id=actor_user_id,
        )
        return delivery.public_id
