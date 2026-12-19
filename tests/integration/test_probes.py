import asyncio
from typing import Annotated

import pytest
from fastapi import Depends
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.pool import AsyncAdaptedQueuePool

from sluice.app import create_app
from sluice.core.config import Settings
from sluice.db.dependencies import get_session
from sluice.db.engine import Database

pytestmark = pytest.mark.integration


async def test_probe_deadline_release_and_shutdown(postgres_settings: Settings) -> None:
    settings = postgres_settings.model_copy(update={"database_readiness_timeout": 0.25})
    app = create_app(settings)
    async with (
        app.router.lifespan_context(app),
        AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client,
    ):
        db: Database = app.state.database
        pool = db.engine.pool
        assert isinstance(pool, AsyncAdaptedQueuePool)
        assert (await client.get("/health")).status_code == 200
        assert pool.checkedin() == pool.checkedout() == 0
        assert (await client.get("/ready")).status_code == 200
        async with db.engine.connect():
            # The pool timeout is 10s. The readiness deadline must win.
            async with asyncio.timeout(2):
                response = await client.get("/ready")
            assert response.status_code == 503
            assert response.headers["content-type"] == "application/problem+json"
            assert response.json() == {
                "type": "about:blank",
                "title": "Service Unavailable",
                "status": 503,
                "code": "database_unavailable",
            }
            assert (await client.get("/health")).status_code == 200

        for _ in range(10):
            response = await client.get("/ready")
            assert response.status_code == 200
            assert response.json() == {"status": "ready"}
            assert pool.checkedout() == 0
        assert pool.checkedin() == 1
    assert pool.checkedin() == 0


async def test_dependency_releases_after_success_and_error(postgres_settings: Settings) -> None:
    app = create_app(postgres_settings)

    entered = asyncio.Event()

    @app.get("/hold")
    async def hold(session: Annotated[AsyncSession, Depends(get_session)]) -> None:
        await session.execute(text("SELECT 1"))
        entered.set()
        await asyncio.Event().wait()

    @app.get("/exercise")
    async def exercise(session: Annotated[AsyncSession, Depends(get_session)], fail: bool) -> int:
        value = await session.scalar(text("SELECT 1"))
        if fail:
            raise RuntimeError("interrupted")
        return int(value)

    async with (
        app.router.lifespan_context(app),
        AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client,
    ):
        pool = app.state.database.engine.pool
        async with asyncio.timeout(5), asyncio.TaskGroup() as tasks:
            request = tasks.create_task(client.get("/hold"))
            await entered.wait()
            request.cancel()
        assert request.cancelled()
        assert pool.checkedout() == 0
        with pytest.raises(RuntimeError, match="interrupted"):
            await client.get("/exercise?fail=true")
        assert pool.checkedout() == 0
        assert (await client.get("/exercise?fail=false")).json() == 1
        assert pool.checkedout() == 0


async def test_exceptional_shutdown_disposes_engine(postgres_settings: Settings) -> None:
    app = create_app(postgres_settings)
    with pytest.raises(RuntimeError, match="interrupted"):
        async with app.router.lifespan_context(app):
            db: Database = app.state.database
            assert await db.is_ready()
            assert isinstance(db.engine.pool, AsyncAdaptedQueuePool)
            pool = db.engine.pool
            assert pool.checkedin() == 1
            raise RuntimeError("interrupted")
    assert pool.checkedin() == 0
    assert not hasattr(app.state, "database")
