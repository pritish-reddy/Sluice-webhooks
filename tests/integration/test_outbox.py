"""B1 transactional outbox tests: atomic job persistence, rollback, mode boundary, constraints."""

from collections.abc import AsyncIterator
from typing import Any
from uuid import uuid4

import httpx
import pytest
from alembic import command
from alembic.config import Config
from cryptography.fernet import Fernet
from httpx import ASGITransport, AsyncClient
from pydantic import SecretStr
from sqlalchemy import event, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.schema import CreateSchema, DropSchema

from sluice.app import create_app
from sluice.core.config import Settings
from sluice.db.engine import Database
from tests.integration.portal import Portal, verify_target
from tests.integration.test_direct import DEL, EVENTS, Stream, payload, register, setup
from tests.signing import SigningKey

pytestmark = pytest.mark.integration


@pytest.fixture
async def worker_portal(
    clerk_configuration: None,
    postgres_settings: Settings,
    database: Database,
) -> AsyncIterator[Portal]:
    schema = f"test_{uuid4().hex}"

    def migrate(conn: Any) -> None:
        config = Config("alembic.ini")
        config.attributes["connection"] = conn
        command.upgrade(config, "head")

    async with database.engine.begin() as conn:
        await verify_target(conn)
        await conn.execute(CreateSchema(schema))
        await conn.execute(
            text("SELECT set_config('search_path', :schema, true)"), {"schema": schema}
        )
        await conn.run_sync(migrate)

    try:
        settings = postgres_settings.model_copy(
            update={
                "database_pool_size": 4,
                "webhook_delivery_mode": "worker",
                "webhook_encryption_key": SecretStr(Fernet.generate_key().decode()),
                "webhook_destinations": tuple(f"http://127.0.0.1:19876/{i}" for i in range(12)),
            }
        )
        app = create_app(settings)
        async with (
            app.router.lifespan_context(app),
            AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client,
        ):
            db: Database = app.state.database

            @event.listens_for(db.engine.sync_engine, "do_connect")
            def select_schema(
                dialect: object, record: object, args: list[Any], params: dict[str, Any]
            ) -> None:
                params["server_settings"] = {"search_path": schema}

            signer = SigningKey()
            app.state.verifier = signer.verifier(settings)
            yield Portal(app, client, db, signer)
    finally:
        async with database.engine.begin() as conn:
            await verify_target(conn)
            await conn.execute(DropSchema(schema, cascade=True))


async def test_worker_mode_persists_jobs_atomically_without_sending(
    worker_portal: Portal, monkeypatch: pytest.MonkeyPatch
) -> None:
    h, m, aid = await setup(worker_portal)
    eps = [await register(worker_portal, h, aid, i) for i in range(3)]
    await worker_portal.client.patch(
        f"/v1/endpoints/{eps[2]['id']}", headers=h, json={"is_enabled": False}
    )

    called: list[Any] = []

    async def forbidden(*args: Any, **kwargs: Any) -> None:
        called.append(True)
        raise AssertionError("API must not dispatch inline in worker mode")

    monkeypatch.setattr(worker_portal.app.state.outbound, "send", forbidden)

    res = await worker_portal.client.post(EVENTS, headers=m, json=payload(aid))
    assert res.status_code == 201
    data = res.json()
    assert data["status"] == "accepted"
    assert data["delivery_count"] == 2
    assert res.headers["location"] == f"/v1/events/{data['id']}"
    assert not called

    async with worker_portal.db.engine.connect() as conn:
        rows = (
            await conn.execute(
                text(
                    "SELECT j.status, j.attempt_limit, j.attempts_used, j.generation, "
                    "j.lease_owner, j.lease_token, j.lease_expires_at, "
                    "j.expires_at > j.next_run_at, d.status "
                    "FROM delivery_jobs j JOIN deliveries d ON d.id = j.delivery_id"
                )
            )
        ).all()
    assert len(rows) == 2
    for row in rows:
        assert row == ("queued", 6, 0, 0, None, None, None, True, "pending")


async def test_worker_mode_zero_match_creates_no_jobs(
    worker_portal: Portal,
) -> None:
    _, m, aid = await setup(worker_portal)
    res = await worker_portal.client.post(EVENTS, headers=m, json=payload(aid))
    assert res.status_code == 201
    assert res.json()["delivery_count"] == 0
    async with worker_portal.db.engine.connect() as conn:
        assert await conn.scalar(text("SELECT count(*) FROM events")) == 1
        assert await conn.scalar(text("SELECT count(*) FROM deliveries")) == 0
        assert await conn.scalar(text("SELECT count(*) FROM delivery_jobs")) == 0


async def test_worker_mode_rollback_leaves_no_orphans(
    worker_portal: Portal, monkeypatch: pytest.MonkeyPatch
) -> None:
    h, m, aid = await setup(worker_portal)
    await register(worker_portal, h, aid, 0)
    await register(worker_portal, h, aid, 1)

    called: list[bool] = []

    async def forbidden(*args: Any, **kwargs: Any) -> None:
        called.append(True)

    monkeypatch.setattr(worker_portal.app.state.outbound, "send", forbidden)

    async with worker_portal.db.engine.begin() as conn:
        await conn.execute(
            text(
                "ALTER TABLE delivery_jobs ADD CONSTRAINT reject_second_job "
                "CHECK (endpoint_id <> 2)"
            )
        )

    res = await worker_portal.client.post(EVENTS, headers=m, json=payload(aid))
    assert res.status_code == 500
    async with worker_portal.db.engine.connect() as conn:
        assert await conn.scalar(text("SELECT count(*) FROM events")) == 0
        assert await conn.scalar(text("SELECT count(*) FROM deliveries")) == 0
        assert await conn.scalar(text("SELECT count(*) FROM delivery_jobs")) == 0
    assert not called


async def test_direct_mode_unchanged_creates_no_jobs(
    portal: Portal, monkeypatch: pytest.MonkeyPatch
) -> None:
    h, m, aid = await setup(portal)
    await register(portal, h, aid, 0)

    async def ok(self: object, request: httpx.Request) -> httpx.Response:
        return httpx.Response(204, stream=Stream())

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", ok)
    res = await portal.client.post(EVENTS, headers=m, json=payload(aid))
    assert res.status_code == 201
    async with portal.db.engine.connect() as conn:
        assert (
            await conn.scalar(text("SELECT count(*) FROM deliveries WHERE status='delivered'")) == 1
        )
        assert await conn.scalar(text("SELECT count(*) FROM delivery_jobs")) == 0


async def test_endpoint_test_stays_synchronous_in_worker_mode(
    worker_portal: Portal, monkeypatch: pytest.MonkeyPatch
) -> None:
    h, _, aid = await setup(worker_portal)
    ep = await register(worker_portal, h, aid, 0)

    async def ok(self: object, request: httpx.Request) -> httpx.Response:
        return httpx.Response(204, stream=Stream())

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", ok)
    res = await worker_portal.client.post(f"/v1/endpoints/{ep['id']}/test", headers=h)
    assert res.status_code == 201
    async with worker_portal.db.engine.connect() as conn:
        assert (
            await conn.scalar(text("SELECT count(*) FROM deliveries WHERE status='delivered'")) == 1
        )
        assert await conn.scalar(text("SELECT count(*) FROM delivery_jobs")) == 0


async def test_replay_rejected_while_job_queued_or_leased(
    worker_portal: Portal,
) -> None:
    h, m, aid = await setup(worker_portal)
    await register(worker_portal, h, aid, 0)
    await worker_portal.client.post(EVENTS, headers=m, json=payload(aid))
    d = (await worker_portal.client.get(DEL, headers=h)).json()["items"][0]

    # Simulate a failed delivery with a queued automatic retry job.
    async with worker_portal.db.engine.begin() as conn:
        await conn.execute(text("UPDATE deliveries SET status = 'failed'"))
    assert (
        await worker_portal.client.post(f"{DEL}/{d['id']}/replay", headers=h)
    ).status_code == 409

    # Simulate a leased in-flight job.
    async with worker_portal.db.engine.begin() as conn:
        await conn.execute(
            text(
                "UPDATE delivery_jobs SET status = 'leased', lease_owner = 'w-1', "
                "lease_token = gen_random_uuid(), lease_expires_at = now() + interval '30 seconds'"
            )
        )
    assert (
        await worker_portal.client.post(f"{DEL}/{d['id']}/replay", headers=h)
    ).status_code == 409


async def test_delivery_jobs_constraints_enforced(worker_portal: Portal) -> None:
    h, m, aid = await setup(worker_portal)
    other, _, second_aid = await setup(worker_portal, "two")
    await register(worker_portal, h, aid, 0)
    await register(worker_portal, other, second_aid, 1)
    await worker_portal.client.post(EVENTS, headers=m, json=payload(aid))

    # Lease columns must be all-present when leased and all-null otherwise.
    async with worker_portal.db.engine.connect() as conn:
        with pytest.raises(IntegrityError):
            await conn.execute(
                text("UPDATE delivery_jobs SET status = 'leased', lease_owner = 'w-1'")
            )
        await conn.rollback()
        with pytest.raises(IntegrityError):
            await conn.execute(text("UPDATE delivery_jobs SET lease_owner = 'w-1'"))
        await conn.rollback()
        with pytest.raises(IntegrityError):
            await conn.execute(text("UPDATE delivery_jobs SET status = 'invalid'"))
        await conn.rollback()
        # Cross-tenant endpoint_id rejected by composite FK.
        with pytest.raises(IntegrityError):
            await conn.execute(
                text("UPDATE delivery_jobs SET endpoint_id = (SELECT max(id) FROM endpoints)")
            )
        await conn.rollback()
        # Duplicate job for same delivery rejected.
        with pytest.raises(IntegrityError):
            await conn.execute(
                text(
                    "INSERT INTO delivery_jobs "
                    "(workspace_id, application_id, delivery_id, endpoint_id, expires_at) "
                    "SELECT workspace_id, application_id, delivery_id, endpoint_id, expires_at "
                    "FROM delivery_jobs LIMIT 1"
                )
            )
        await conn.rollback()
