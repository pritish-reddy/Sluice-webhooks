"""B2 worker integration tests: SKIP LOCKED claims, no held DB conn, leases, recovery, fencing."""

import asyncio
from dataclasses import replace
from datetime import UTC, datetime
from typing import Any

import httpx
import pytest
from sqlalchemy import text
from standardwebhooks.webhooks import Webhook

from sluice.webhooks.queue import (
    claim_due_jobs,
    finalize_job,
    recover_expired_leases,
    renew_lease,
)
from sluice.webhooks.transport import Outcome
from sluice.webhooks.worker import DeliveryWorker
from tests.integration.portal import Portal
from tests.integration.test_direct import EVENTS, Stream, payload, register, setup

pytestmark = pytest.mark.integration


async def test_two_workers_claim_without_duplication_and_release_db(
    worker_portal: Portal, monkeypatch: pytest.MonkeyPatch
) -> None:
    h, m, aid = await setup(worker_portal)
    eps = [await register(worker_portal, h, aid, i) for i in range(6)]
    for _ in range(2):
        res = await worker_portal.client.post(EVENTS, headers=m, json=payload(aid))
        assert res.status_code == 201 and res.json()["delivery_count"] == 6

    delivered: list[str] = []
    lock = asyncio.Lock()

    async def handle(self: object, request: httpx.Request) -> httpx.Response:
        async with lock:
            delivered.append(request.headers["webhook-id"])
        idx = int(request.url.path[1:])
        Webhook(eps[idx]["signing_secret"]).verify(request.content, dict(request.headers))
        await asyncio.sleep(0.02)
        return httpx.Response(204, stream=Stream())

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", handle)

    settings = worker_portal.app.state.settings.model_copy(
        update={
            "webhook_worker_batch_size": 4,
            "webhook_worker_concurrency": 4,
            "webhook_worker_poll_interval": 0.05,
        }
    )
    w1 = DeliveryWorker(
        settings, worker_portal.db, worker_portal.app.state.outbound, worker_id="w-1"
    )
    w2 = DeliveryWorker(
        settings, worker_portal.db, worker_portal.app.state.outbound, worker_id="w-2"
    )

    async def drive(worker: DeliveryWorker) -> None:
        while True:
            claimed = await worker.run_once()
            if claimed == 0 and not worker._inflight:
                break
            await asyncio.sleep(0.01)
        await worker.drain()

    await asyncio.gather(drive(w1), drive(w2))
    assert len(delivered) == 12
    assert len(set(delivered)) == 12
    assert w1.processed_count + w2.processed_count == 12
    assert worker_portal.db.engine.pool.checkedout() == 0

    async with worker_portal.db.engine.connect() as conn:
        assert (
            await conn.scalar(text("SELECT count(*) FROM deliveries WHERE status='delivered'"))
            == 12
        )
        assert (
            await conn.scalar(text("SELECT count(*) FROM delivery_jobs WHERE status='succeeded'"))
            == 12
        )


async def test_no_db_connection_held_during_http_send(
    worker_portal: Portal, monkeypatch: pytest.MonkeyPatch
) -> None:
    h, m, aid = await setup(worker_portal)
    await register(worker_portal, h, aid, 0)
    await worker_portal.client.post(EVENTS, headers=m, json=payload(aid))

    observed: list[int] = []

    async def handle(self: object, request: httpx.Request) -> httpx.Response:
        observed.append(worker_portal.db.engine.pool.checkedout())
        return httpx.Response(204, stream=Stream())

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", handle)

    worker = DeliveryWorker(
        worker_portal.app.state.settings,
        worker_portal.db,
        worker_portal.app.state.outbound,
        worker_id="w-sole",
    )
    assert await worker.run_once() == 1
    await worker.drain()
    assert observed == [0]
    assert worker_portal.db.engine.pool.checkedout() == 0


async def test_lease_expiry_recovery_and_stale_completion_fencing(
    worker_portal: Portal,
) -> None:
    h, m, aid = await setup(worker_portal)
    await register(worker_portal, h, aid, 0)
    await worker_portal.client.post(EVENTS, headers=m, json=payload(aid))

    claimed = await claim_due_jobs(
        worker_portal.db,
        worker_portal.app.state.outbound,
        worker_id="crashed-worker",
        batch_size=5,
        lease_seconds=30,
    )
    assert len(claimed) == 1
    job = claimed[0]

    # Active lease can be renewed only with matching token & generation.
    assert (
        await renew_lease(
            worker_portal.db,
            job_id=job.job_id,
            lease_token=job.lease_token,
            generation=job.generation + 1,
            lease_seconds=30,
        )
        is False
    )
    assert (
        await renew_lease(
            worker_portal.db,
            job_id=job.job_id,
            lease_token=job.lease_token,
            generation=job.generation,
            lease_seconds=30,
        )
        is True
    )

    # Simulate worker crash & lease expiration.
    async with worker_portal.db.engine.begin() as conn:
        await conn.execute(
            text("UPDATE delivery_jobs SET lease_expires_at = now() - interval '5 seconds'")
        )

    recovered = await recover_expired_leases(worker_portal.db)
    assert recovered == 1

    async with worker_portal.db.engine.connect() as conn:
        j_row = (
            await conn.execute(
                text(
                    "SELECT status, quarantine_reason, lease_owner, lease_token, lease_expires_at "
                    "FROM delivery_jobs"
                )
            )
        ).one()
        assert j_row == ("quarantined", "lease_expired", None, None, None)
        assert await conn.scalar(text("SELECT status FROM deliveries")) == "unknown"
        a_row = (
            await conn.execute(
                text("SELECT status, error_type, finished_at IS NOT NULL FROM delivery_attempts")
            )
        ).one()
        assert a_row == ("unknown", "lease_expired", True)

    # Stale worker wakes up late and tries to finalize -> fenced out!
    committed = await finalize_job(
        worker_portal.db,
        job,
        Outcome("delivered", 200),
        signed_at=datetime.now(UTC),
        duration_ms=50,
    )
    assert committed is False

    # Recovered state remains intact.
    async with worker_portal.db.engine.connect() as conn:
        assert await conn.scalar(text("SELECT status FROM deliveries")) == "unknown"
        assert await conn.scalar(text("SELECT status FROM delivery_jobs")) == "quarantined"
        assert await conn.scalar(text("SELECT status FROM delivery_attempts")) == "unknown"


async def test_presend_policy_revalidation_quarantines_without_http(
    worker_portal: Portal, monkeypatch: pytest.MonkeyPatch
) -> None:
    h, m, aid = await setup(worker_portal)
    ep = await register(worker_portal, h, aid, 0)
    await worker_portal.client.post(EVENTS, headers=m, json=payload(aid))

    # Disable endpoint AFTER acceptance, BEFORE worker claims.
    await worker_portal.client.patch(
        f"/v1/endpoints/{ep['id']}", headers=h, json={"is_enabled": False}
    )

    called: list[bool] = []

    async def forbidden(*args: Any, **kwargs: Any) -> None:
        called.append(True)

    monkeypatch.setattr(worker_portal.app.state.outbound, "send", forbidden)

    claimed = await claim_due_jobs(
        worker_portal.db,
        worker_portal.app.state.outbound,
        worker_id="w-1",
        batch_size=5,
        lease_seconds=30,
    )
    assert claimed == []
    assert not called

    async with worker_portal.db.engine.connect() as conn:
        assert (
            await conn.execute(text("SELECT status, quarantine_reason FROM delivery_jobs"))
        ).one() == ("quarantined", "endpoint_disabled")
        assert await conn.scalar(text("SELECT status FROM deliveries")) == "failed"


async def test_claim_due_jobs_finishes_terminal_delivery_states(worker_portal: Portal) -> None:
    h, m, aid = await setup(worker_portal)
    for index in range(6):
        await register(worker_portal, h, aid, index)
    await worker_portal.client.post(EVENTS, headers=m, json=payload(aid))

    async with worker_portal.db.engine.begin() as conn:
        await conn.execute(
            text(
                "UPDATE deliveries SET status = 'delivered' WHERE id = "
                "(SELECT delivery_id FROM delivery_jobs ORDER BY id OFFSET 0 LIMIT 1)"
            )
        )
        await conn.execute(
            text(
                "UPDATE deliveries SET status = 'delivering' WHERE id = "
                "(SELECT delivery_id FROM delivery_jobs ORDER BY id OFFSET 1 LIMIT 1)"
            )
        )
        await conn.execute(
            text(
                "UPDATE delivery_jobs SET expires_at = now() - interval '1 second' "
                "WHERE id = (SELECT id FROM delivery_jobs ORDER BY id OFFSET 2 LIMIT 1)"
            )
        )
        await conn.execute(
            text(
                "UPDATE delivery_jobs SET expires_at = now() - interval '1 second' "
                "WHERE id = (SELECT id FROM delivery_jobs ORDER BY id OFFSET 3 LIMIT 1)"
            )
        )
        await conn.execute(
            text(
                "UPDATE deliveries SET status = 'failed' WHERE id = "
                "(SELECT delivery_id FROM delivery_jobs ORDER BY id OFFSET 3 LIMIT 1)"
            )
        )
        await conn.execute(
            text(
                "UPDATE delivery_jobs SET attempts_used = attempt_limit "
                "WHERE id IN (SELECT id FROM delivery_jobs ORDER BY id OFFSET 4 LIMIT 2)"
            )
        )
        await conn.execute(
            text(
                "UPDATE deliveries SET status = 'failed' WHERE id = "
                "(SELECT delivery_id FROM delivery_jobs ORDER BY id OFFSET 5 LIMIT 1)"
            )
        )

    claimed = await claim_due_jobs(
        worker_portal.db,
        worker_portal.app.state.outbound,
        worker_id="w-terminal",
        batch_size=10,
        lease_seconds=30,
    )
    assert claimed == []
    async with worker_portal.db.engine.connect() as conn:
        jobs = (
            await conn.execute(
                text("SELECT status, quarantine_reason FROM delivery_jobs ORDER BY id")
            )
        ).all()
        deliveries = (
            (await conn.execute(text("SELECT status FROM deliveries ORDER BY id"))).scalars().all()
        )
    assert jobs == [
        ("succeeded", None),
        ("quarantined", "delivery_in_flight"),
        ("quarantined", "max_age_exceeded"),
        ("quarantined", "max_age_exceeded"),
        ("quarantined", "retry_budget_exhausted"),
        ("quarantined", "retry_budget_exhausted"),
    ]
    assert deliveries == ["delivered", "delivering", "failed", "failed", "failed", "failed"]


async def test_claim_due_jobs_quarantines_unusable_signing_secrets(worker_portal: Portal) -> None:
    h, m, aid = await setup(worker_portal)
    for index in range(4):
        await register(worker_portal, h, aid, index)
    await worker_portal.client.post(EVENTS, headers=m, json=payload(aid))

    async with worker_portal.db.engine.begin() as conn:
        await conn.execute(
            text(
                "DELETE FROM endpoint_secrets WHERE endpoint_id = "
                "(SELECT endpoint_id FROM delivery_jobs ORDER BY id OFFSET 0 LIMIT 1)"
            )
        )
        await conn.execute(
            text(
                "UPDATE endpoint_secrets SET revoked_at = now() WHERE endpoint_id = "
                "(SELECT endpoint_id FROM delivery_jobs ORDER BY id OFFSET 1 LIMIT 1)"
            )
        )
        await conn.execute(
            text(
                "UPDATE endpoint_secrets SET expires_at = now() - interval '1 second' "
                "WHERE endpoint_id = "
                "(SELECT endpoint_id FROM delivery_jobs ORDER BY id OFFSET 2 LIMIT 1)"
            )
        )
        await conn.execute(
            text(
                "UPDATE endpoint_secrets SET encrypted_secret = :invalid WHERE endpoint_id = "
                "(SELECT endpoint_id FROM delivery_jobs ORDER BY id OFFSET 3 LIMIT 1)"
            ),
            {"invalid": b"not-a-fernet-token"},
        )

    claimed = await claim_due_jobs(
        worker_portal.db,
        worker_portal.app.state.outbound,
        worker_id="w-secret",
        batch_size=10,
        lease_seconds=30,
    )
    assert claimed == []
    async with worker_portal.db.engine.connect() as conn:
        reasons = (
            (await conn.execute(text("SELECT quarantine_reason FROM delivery_jobs ORDER BY id")))
            .scalars()
            .all()
        )
    assert reasons == [
        "secret_unavailable",
        "secret_unavailable",
        "secret_unavailable",
        "secret_decrypt_failed",
    ]


async def test_claim_due_jobs_rechecks_application_and_transport_policy(
    worker_portal: Portal,
) -> None:
    h, m, aid = await setup(worker_portal)
    endpoint = await register(worker_portal, h, aid, 0)
    out = worker_portal.app.state.outbound
    settings = out.settings
    cipher = out.cipher
    destination = "http://127.0.0.1:19876/changed"

    await worker_portal.client.post(EVENTS, headers=m, json=payload(aid))
    async with worker_portal.db.engine.begin() as conn:
        await conn.execute(text("UPDATE applications SET is_active = false"))
    assert (
        await claim_due_jobs(
            worker_portal.db, out, worker_id="w-policy", batch_size=1, lease_seconds=30
        )
        == []
    )
    async with worker_portal.db.engine.begin() as conn:
        await conn.execute(text("UPDATE applications SET is_active = true"))
    out.cipher = None
    await worker_portal.client.post(EVENTS, headers=m, json=payload(aid))
    assert (
        await claim_due_jobs(
            worker_portal.db, out, worker_id="w-policy", batch_size=1, lease_seconds=30
        )
        == []
    )

    out.cipher = cipher
    out.settings = settings.model_copy(update={"webhook_destinations": ()})
    await worker_portal.client.post(EVENTS, headers=m, json=payload(aid))
    assert (
        await claim_due_jobs(
            worker_portal.db, out, worker_id="w-policy", batch_size=1, lease_seconds=30
        )
        == []
    )

    out.settings = settings
    await worker_portal.client.post(EVENTS, headers=m, json=payload(aid))
    async with worker_portal.db.engine.begin() as conn:
        await conn.execute(
            text("UPDATE endpoints SET url = :url WHERE public_id = :id"),
            {"url": destination + "/changed", "id": endpoint["id"]},
        )
    assert (
        await claim_due_jobs(
            worker_portal.db, out, worker_id="w-policy", batch_size=1, lease_seconds=30
        )
        == []
    )

    async with worker_portal.db.engine.connect() as conn:
        reasons = (
            (await conn.execute(text("SELECT quarantine_reason FROM delivery_jobs ORDER BY id")))
            .scalars()
            .all()
        )
    assert reasons == [
        "application_disabled",
        "encryption_unavailable",
        "destination_blocked",
        "destination_changed",
    ]


async def test_recovery_preserves_non_delivering_delivery_state(worker_portal: Portal) -> None:
    h, m, aid = await setup(worker_portal)
    await register(worker_portal, h, aid, 0)
    await worker_portal.client.post(EVENTS, headers=m, json=payload(aid))
    assert (
        len(
            await claim_due_jobs(
                worker_portal.db,
                worker_portal.app.state.outbound,
                worker_id="w-expired",
                batch_size=1,
                lease_seconds=30,
            )
        )
        == 1
    )

    async with worker_portal.db.engine.begin() as conn:
        await conn.execute(text("UPDATE deliveries SET status = 'failed'"))
        await conn.execute(
            text("UPDATE delivery_jobs SET lease_expires_at = now() - interval '1 second'")
        )

    assert await recover_expired_leases(worker_portal.db) == 1
    async with worker_portal.db.engine.connect() as conn:
        assert await conn.scalar(text("SELECT status FROM deliveries")) == "failed"
        assert await conn.scalar(text("SELECT status FROM delivery_attempts")) == "unknown"


async def test_finalize_job_tolerates_missing_delivery_and_attempt(worker_portal: Portal) -> None:
    h, m, aid = await setup(worker_portal)
    await register(worker_portal, h, aid, 0)
    await worker_portal.client.post(EVENTS, headers=m, json=payload(aid))
    claimed = (
        await claim_due_jobs(
            worker_portal.db,
            worker_portal.app.state.outbound,
            worker_id="w-orphan",
            batch_size=1,
            lease_seconds=30,
        )
    )[0]
    async with worker_portal.db.engine.begin() as conn:
        await conn.execute(
            text("DELETE FROM delivery_attempts WHERE id = :id"), {"id": claimed.attempt_id}
        )

    assert await finalize_job(
        worker_portal.db,
        replace(claimed, delivery_id=claimed.delivery_id + 1),
        Outcome("delivered", 204),
        signed_at=datetime.now(UTC),
        duration_ms=10,
    )
    async with worker_portal.db.engine.connect() as conn:
        assert await conn.scalar(text("SELECT status FROM delivery_jobs")) == "succeeded"
        assert await conn.scalar(text("SELECT status FROM deliveries")) == "delivering"


async def test_legacy_pending_deliveries_ignored_by_worker(
    worker_portal: Portal,
) -> None:
    h, m, aid = await setup(worker_portal)
    await register(worker_portal, h, aid, 0)
    await worker_portal.client.post(EVENTS, headers=m, json=payload(aid))
    # Delete the job row to simulate a legacy direct-mode pending delivery.
    async with worker_portal.db.engine.begin() as conn:
        await conn.execute(text("DELETE FROM delivery_jobs"))

    claimed = await claim_due_jobs(
        worker_portal.db,
        worker_portal.app.state.outbound,
        worker_id="w-1",
        batch_size=5,
        lease_seconds=30,
    )
    assert claimed == []
    async with worker_portal.db.engine.connect() as conn:
        assert await conn.scalar(text("SELECT status FROM deliveries")) == "pending"


async def test_graceful_shutdown_drains_inflight(
    worker_portal: Portal, monkeypatch: pytest.MonkeyPatch
) -> None:
    h, m, aid = await setup(worker_portal)
    await register(worker_portal, h, aid, 0)
    await worker_portal.client.post(EVENTS, headers=m, json=payload(aid))

    started = asyncio.Event()
    release = asyncio.Event()

    async def slow(self: object, request: httpx.Request) -> httpx.Response:
        started.set()
        await release.wait()
        return httpx.Response(204, stream=Stream())

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", slow)

    settings = worker_portal.app.state.settings.model_copy(
        update={
            "webhook_worker_poll_interval": 0.05,
            "webhook_worker_shutdown_timeout": 5.0,
        }
    )
    worker = DeliveryWorker(
        settings, worker_portal.db, worker_portal.app.state.outbound, worker_id="w-drain"
    )
    loop_task = asyncio.create_task(worker.run())
    await asyncio.wait_for(started.wait(), 5)
    worker.request_stop()
    await asyncio.sleep(0.05)
    assert not loop_task.done()
    release.set()
    await asyncio.wait_for(loop_task, 5)
    assert worker.processed_count == 1
    async with worker_portal.db.engine.connect() as conn:
        assert await conn.scalar(text("SELECT status FROM delivery_jobs")) == "succeeded"
