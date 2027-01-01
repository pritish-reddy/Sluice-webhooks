"""B4 publisher idempotency tests: replay, conflict, tenant/app scoping, concurrency, mode guard."""

import asyncio

import pytest
from sqlalchemy import text

from tests.integration.portal import Portal
from tests.integration.test_direct import APPS, EVENTS, payload, register, setup

pytestmark = pytest.mark.integration


async def test_direct_mode_still_rejects_idempotency_key(portal: Portal) -> None:
    _, m, aid = await setup(portal)
    res = await portal.client.post(
        EVENTS, headers={**m, "Idempotency-Key": "evt_direct_1"}, json=payload(aid)
    )
    assert res.status_code == 422
    assert res.json()["code"] == "idempotency_unsupported"


async def test_worker_mode_idempotency_replay_conflict_and_scoping(
    worker_portal: Portal,
) -> None:
    h, m, aid = await setup(worker_portal)
    other_h, other_m, other_aid = await setup(worker_portal, "two")
    app2 = (await worker_portal.client.post(APPS, headers=h, json={"name": "Second"})).json()["id"]
    await register(worker_portal, h, aid, 0)
    await register(worker_portal, h, app2, 1)
    await register(worker_portal, other_h, other_aid, 2)

    body = payload(aid)
    first = await worker_portal.client.post(
        EVENTS, headers={**m, "Idempotency-Key": "order-123"}, json=body
    )
    assert first.status_code == 201
    assert "idempotency-replayed" not in first.headers

    # Identical semantic body (even with different JSON key order) replays original response!
    reordered = {
        "metadata": body["metadata"],
        "data": body["data"],
        "type": body["type"],
        "application_id": aid,
    }
    replay = await worker_portal.client.post(
        EVENTS, headers={**m, "Idempotency-Key": "order-123"}, json=reordered
    )
    assert replay.status_code == 201
    assert replay.headers["idempotency-replayed"] == "true"
    assert replay.json() == first.json()
    assert replay.headers["location"] == first.headers["location"]

    # Same key + different body -> 409 conflict!
    conflict = await worker_portal.client.post(
        EVENTS,
        headers={**m, "Idempotency-Key": "order-123"},
        json={**body, "data": {"doc": "different"}},
    )
    assert conflict.status_code == 409
    assert conflict.json()["code"] == "idempotency_key_conflict"

    # Same key in a different application (same workspace) is completely independent!
    app2_res = await worker_portal.client.post(
        EVENTS,
        headers={**m, "Idempotency-Key": "order-123"},
        json={**body, "application_id": app2},
    )
    assert app2_res.status_code == 201
    assert app2_res.json()["id"] != first.json()["id"]

    # Same key in a different workspace is completely independent!
    other_res = await worker_portal.client.post(
        EVENTS,
        headers={**other_m, "Idempotency-Key": "order-123"},
        json={**body, "application_id": other_aid},
    )
    assert other_res.status_code == 201
    assert other_res.json()["id"] != first.json()["id"]

    # Unkeyed publications are still independent and create distinct events.
    u1 = await worker_portal.client.post(EVENTS, headers=m, json=body)
    u2 = await worker_portal.client.post(EVENTS, headers=m, json=body)
    assert u1.status_code == 201 and u2.status_code == 201
    assert u1.json()["id"] != u2.json()["id"]

    # Invalid Idempotency-Key values rejected with 422.
    for bad in ("", "has space", "x" * 256, "bad\x07key"):
        res = await worker_portal.client.post(
            EVENTS, headers={**m, "Idempotency-Key": bad}, json=body
        )
        assert res.status_code == 422
        assert res.json()["code"] == "invalid_idempotency_key"

    # Duplicate key header rejected.
    dup_hdr = await worker_portal.client.post(
        EVENTS,
        headers=[
            ("Authorization", m["Authorization"]),
            ("Idempotency-Key", "a"),
            ("Idempotency-Key", "b"),
        ],
        json=body,
    )
    assert dup_hdr.status_code == 422

    async with worker_portal.db.engine.connect() as conn:
        assert await conn.scalar(text("SELECT count(*) FROM events")) == 5
        assert await conn.scalar(text("SELECT count(*) FROM deliveries")) == 5
        assert await conn.scalar(text("SELECT count(*) FROM delivery_jobs")) == 5


async def test_concurrent_same_key_creates_single_event_and_job(
    worker_portal: Portal,
) -> None:
    h, m, aid = await setup(worker_portal)
    await register(worker_portal, h, aid, 0)
    await register(worker_portal, h, aid, 1)
    body = payload(aid)

    responses = await asyncio.gather(
        *(
            worker_portal.client.post(
                EVENTS, headers={**m, "Idempotency-Key": "concurrent-1"}, json=body
            )
            for _ in range(5)
        )
    )
    assert all(r.status_code == 201 for r in responses)
    ids = {r.json()["id"] for r in responses}
    assert len(ids) == 1
    assert sum(1 for r in responses if r.headers.get("idempotency-replayed") == "true") == 4

    async with worker_portal.db.engine.connect() as conn:
        assert await conn.scalar(text("SELECT count(*) FROM events")) == 1
        assert await conn.scalar(text("SELECT count(*) FROM deliveries")) == 2
        assert await conn.scalar(text("SELECT count(*) FROM delivery_jobs")) == 2
