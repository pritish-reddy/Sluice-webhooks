"""B3 integration tests: persisted retry schedule, exhaustion, quarantine, and operator redrive."""

import random
from uuid import UUID

import httpx
import pytest
from sqlalchemy import text

from sluice.webhooks.queue import RedriveError, redrive_job
from sluice.webhooks.retry import RetryPolicy
from sluice.webhooks.worker import DeliveryWorker
from tests.integration.portal import Portal
from tests.integration.test_direct import DEL, EVENTS, Stream, payload, register, setup

pytestmark = pytest.mark.integration


async def test_retry_schedule_persists_then_exhausts_then_redrives(
    worker_portal: Portal, monkeypatch: pytest.MonkeyPatch
) -> None:
    h, m, aid = await setup(worker_portal)
    wid = UUID(h["X-Workspace-Id"])
    await register(worker_portal, h, aid, 0)
    await worker_portal.client.post(EVENTS, headers=m, json=payload(aid))
    d = (await worker_portal.client.get(DEL, headers=h)).json()["items"][0]
    did = UUID(d["id"])

    # Shrink attempt limit to 2 for fast deterministic verification.
    async with worker_portal.db.engine.begin() as conn:
        await conn.execute(text("UPDATE delivery_jobs SET attempt_limit = 2"))

    responses = [
        httpx.Response(429, headers={"Retry-After": "5"}, stream=Stream()),
        httpx.Response(503, stream=Stream()),
        httpx.Response(204, stream=Stream()),
    ]
    calls: list[httpx.Request] = []

    async def handle(self: object, request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return responses[len(calls) - 1]

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", handle)

    worker = DeliveryWorker(
        worker_portal.app.state.settings,
        worker_portal.db,
        worker_portal.app.state.outbound,
        worker_id="w-retry",
        retry_policy=RetryPolicy(max_attempts=2, base_delay_seconds=1.0, max_delay_seconds=60.0),
        rng=random.Random(1),
    )

    # Attempt 1 -> 429 with Retry-After: 5 -> queued in future!
    assert await worker.run_once() == 1
    await worker.drain()

    async with worker_portal.db.engine.connect() as conn:
        row = (
            await conn.execute(
                text(
                    "SELECT status, attempts_used, last_error_code, "
                    "next_run_at > now() + interval '2 seconds' FROM delivery_jobs"
                )
            )
        ).one()
        assert row == ("queued", 1, "http_429", True)
        assert await conn.scalar(text("SELECT status FROM deliveries")) == "failed"
        assert await conn.scalar(text("SELECT next_retry_at IS NOT NULL FROM deliveries")) is True

    # Not due yet -> worker claims nothing.
    assert await worker.run_once() == 0

    # Advance DB schedule to due -> Attempt 2 -> 503 -> budget exhausted -> quarantined!
    async with worker_portal.db.engine.begin() as conn:
        await conn.execute(
            text("UPDATE delivery_jobs SET next_run_at = now() - interval '1 second'")
        )

    assert await worker.run_once() == 1
    await worker.drain()

    async with worker_portal.db.engine.connect() as conn:
        row = (
            await conn.execute(
                text(
                    "SELECT status, attempts_used, quarantine_reason, last_error_code "
                    "FROM delivery_jobs"
                )
            )
        ).one()
        assert row == ("quarantined", 2, "retry_budget_exhausted", "http_503")

    # Wrong workspace cannot redrive.
    other, _, _ = await setup(worker_portal, "two")
    with pytest.raises(RedriveError, match="delivery_not_found"):
        await redrive_job(
            worker_portal.db,
            worker_portal.app.state.outbound,
            workspace_public_id=UUID(other["X-Workspace-Id"]),
            delivery_public_id=did,
            reason="cross-tenant attempt",
        )

    # Authorized operator redrive preserves delivery ID & history and grants fresh budget.
    redriven = await redrive_job(
        worker_portal.db,
        worker_portal.app.state.outbound,
        workspace_public_id=wid,
        delivery_public_id=did,
        reason="receiver recovered",
        extra_attempts=1,
    )
    assert redriven == did

    # Redriving a queued (non-quarantined) job is rejected.
    with pytest.raises(RedriveError, match="job_not_quarantined"):
        await redrive_job(
            worker_portal.db,
            worker_portal.app.state.outbound,
            workspace_public_id=wid,
            delivery_public_id=did,
            reason="duplicate redrive",
        )

    # Attempt 3 succeeds with same webhook-id and preserved history.
    assert await worker.run_once() == 1
    await worker.drain()

    assert len(calls) == 3
    assert {req.headers["webhook-id"] for req in calls} == {str(did)}
    async with worker_portal.db.engine.connect() as conn:
        assert await conn.scalar(text("SELECT status FROM deliveries")) == "delivered"
        assert (
            await conn.execute(
                text("SELECT status, redrive_count, last_redrive_reason FROM delivery_jobs")
            )
        ).one() == ("succeeded", 1, "receiver recovered")
        attempts = (
            await conn.execute(
                text(
                    "SELECT attempt_number, status, response_status_code "
                    "FROM delivery_attempts ORDER BY attempt_number"
                )
            )
        ).all()
        assert attempts == [(1, "failed", 429), (2, "failed", 503), (3, "delivered", 204)]


async def test_timeout_quarantines_conservatively_by_default(
    worker_portal: Portal, monkeypatch: pytest.MonkeyPatch
) -> None:
    h, m, aid = await setup(worker_portal)
    await register(worker_portal, h, aid, 0)
    await worker_portal.client.post(EVENTS, headers=m, json=payload(aid))

    async def timeout_handler(self: object, request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("simulated timeout")

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", timeout_handler)

    worker = DeliveryWorker(
        worker_portal.app.state.settings,
        worker_portal.db,
        worker_portal.app.state.outbound,
        worker_id="w-timeout",
    )
    assert await worker.run_once() == 1
    await worker.drain()

    async with worker_portal.db.engine.connect() as conn:
        assert (
            await conn.execute(
                text("SELECT status, quarantine_reason, last_error_code FROM delivery_jobs")
            )
        ).one() == ("quarantined", "timeout", "timeout")
        assert await conn.scalar(text("SELECT status FROM deliveries")) == "unknown"
        assert await conn.scalar(text("SELECT response_status_code FROM delivery_attempts")) is None


@pytest.mark.parametrize(
    ("replay_status", "job_status", "last_error"),
    [(204, "succeeded", None), (400, "quarantined", "http_400")],
)
async def test_manual_replay_updates_quarantined_worker_job(
    worker_portal: Portal,
    monkeypatch: pytest.MonkeyPatch,
    replay_status: int,
    job_status: str,
    last_error: str | None,
) -> None:
    h, m, aid = await setup(worker_portal)
    await register(worker_portal, h, aid, 0)
    await worker_portal.client.post(EVENTS, headers=m, json=payload(aid))
    responses = [
        httpx.Response(400, stream=Stream()),
        httpx.Response(replay_status, stream=Stream()),
    ]

    async def handle(self: object, request: httpx.Request) -> httpx.Response:
        return responses.pop(0)

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", handle)
    worker = DeliveryWorker(
        worker_portal.app.state.settings,
        worker_portal.db,
        worker_portal.app.state.outbound,
        worker_id="w-manual",
    )
    assert await worker.run_once() == 1
    await worker.drain()
    delivery = (await worker_portal.client.get(DEL, headers=h)).json()["items"][0]

    replay = await worker_portal.client.post(
        f"{DEL}/{delivery['id']}/replay",
        headers=h,
        json={"reason": "receiver checked"},
    )

    assert replay.status_code == 200
    assert replay.json()["status"] == ("delivered" if replay_status == 204 else "failed")
    async with worker_portal.db.engine.connect() as conn:
        assert (
            await conn.execute(
                text("SELECT status, last_error_code, lease_owner FROM delivery_jobs")
            )
        ).one() == (job_status, last_error, None)
        assert await conn.scalar(text("SELECT count(*) FROM delivery_attempts")) == 2


async def test_redrive_rejects_missing_and_ineligible_jobs(worker_portal: Portal) -> None:
    h, m, aid = await setup(worker_portal)
    workspace_id = UUID(h["X-Workspace-Id"])
    for index in range(3):
        await register(worker_portal, h, aid, index)
    await worker_portal.client.post(EVENTS, headers=m, json=payload(aid))
    async with worker_portal.db.engine.connect() as conn:
        rows = (
            await conn.execute(
                text(
                    "SELECT d.public_id, j.id FROM deliveries d JOIN delivery_jobs j "
                    "ON j.delivery_id = d.id ORDER BY j.id"
                )
            )
        ).all()
    delivery_ids = [row.public_id for row in rows]

    with pytest.raises(RedriveError, match="workspace_not_found"):
        await redrive_job(
            worker_portal.db,
            worker_portal.app.state.outbound,
            workspace_public_id=UUID(int=0),
            delivery_public_id=delivery_ids[0],
            reason="operator retry",
        )
    with pytest.raises(RedriveError, match="delivery_not_found"):
        await redrive_job(
            worker_portal.db,
            worker_portal.app.state.outbound,
            workspace_public_id=workspace_id,
            delivery_public_id=UUID(int=0),
            reason="operator retry",
        )

    async with worker_portal.db.engine.begin() as conn:
        await conn.execute(text("DELETE FROM delivery_jobs WHERE id = :id"), {"id": rows[0].id})
        await conn.execute(
            text(
                "UPDATE delivery_jobs SET status = 'quarantined', quarantined_at = now(), "
                "quarantine_reason = 'test' WHERE id = :id"
            ),
            {"id": rows[1].id},
        )
    with pytest.raises(RedriveError, match="job_not_found"):
        await redrive_job(
            worker_portal.db,
            worker_portal.app.state.outbound,
            workspace_public_id=workspace_id,
            delivery_public_id=delivery_ids[0],
            reason="operator retry",
        )
    with pytest.raises(RedriveError, match="delivery_ineligible"):
        await redrive_job(
            worker_portal.db,
            worker_portal.app.state.outbound,
            workspace_public_id=workspace_id,
            delivery_public_id=delivery_ids[1],
            reason="operator retry",
        )

    async with worker_portal.db.engine.begin() as conn:
        await conn.execute(
            text(
                "UPDATE delivery_jobs SET status = 'quarantined', quarantined_at = now(), "
                "quarantine_reason = 'test' WHERE id = :id"
            ),
            {"id": rows[2].id},
        )
        await conn.execute(
            text(
                "UPDATE deliveries SET status = 'failed' WHERE id = "
                "(SELECT delivery_id FROM delivery_jobs WHERE id = :id)"
            ),
            {"id": rows[2].id},
        )
        await conn.execute(
            text(
                "UPDATE endpoints SET is_enabled = false WHERE id = "
                "(SELECT endpoint_id FROM delivery_jobs WHERE id = :id)"
            ),
            {"id": rows[2].id},
        )
    with pytest.raises(RedriveError, match="endpoint_disabled"):
        await redrive_job(
            worker_portal.db,
            worker_portal.app.state.outbound,
            workspace_public_id=workspace_id,
            delivery_public_id=delivery_ids[2],
            reason="operator retry",
        )
