import asyncio

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError, InvalidRequestError
from sqlalchemy.exc import TimeoutError as PoolTimeout
from sqlalchemy.pool import AsyncAdaptedQueuePool

from sluice.core.config import Settings
from sluice.db.engine import Database

pytestmark = pytest.mark.integration


async def test_sequential_queries_and_session_close(database: Database) -> None:
    pool = database.engine.pool
    assert isinstance(pool, AsyncAdaptedQueuePool)
    assert pool.checkedout() == 0
    async with database.sessions() as session:
        assert pool.checkedout() == 0
        assert await session.scalar(text("SELECT 1")) == 1
        assert await session.scalar(text("SELECT current_database()")) == "sluice_test"
        assert pool.checkedout() == 1
    assert pool.checkedout() == 0
    with pytest.raises(InvalidRequestError):
        await session.execute(text("SELECT 1"))


async def test_concurrent_sessions_use_distinct_connections(postgres_settings: Settings) -> None:
    db = Database(postgres_settings.model_copy(update={"database_max_overflow": 1}))
    barrier = asyncio.Barrier(2)

    async def query() -> int:
        async with db.sessions() as session:
            pid = await session.scalar(text("SELECT pg_backend_pid()"))
            await barrier.wait()
            return int(pid)

    try:
        async with asyncio.timeout(5):
            first, second = await asyncio.gather(query(), query())
        assert first != second
    finally:
        await db.engine.dispose()


async def test_transactions_and_implicit_close_rollback(database: Database) -> None:
    # The one-slot pool keeps this temporary table on a single backend.
    async with database.sessions() as session:
        async with session.begin():
            await session.execute(text("CREATE TEMP TABLE txn_probe (value int)"))
            await session.execute(text("INSERT INTO txn_probe VALUES (1)"))
        await session.execute(text("INSERT INTO txn_probe VALUES (2)"))
        await session.rollback()
        await session.execute(text("INSERT INTO txn_probe VALUES (3)"))

    with pytest.raises(RuntimeError, match="abort"):
        async with database.sessions() as session, session.begin():
            await session.execute(text("INSERT INTO txn_probe VALUES (4)"))
            raise RuntimeError("abort")

    async with database.sessions() as session:
        result = await session.scalars(text("SELECT value FROM txn_probe"))
        assert result.all() == [1]


async def test_failed_query_releases_single_slot(database: Database) -> None:
    with pytest.raises(DBAPIError):
        async with database.sessions() as session:
            await session.execute(text("SELECT 1 / 0"))
    assert await database.is_ready()


async def test_cancellation_releases_single_slot(database: Database) -> None:
    acquired = asyncio.Event()

    async def hold() -> None:
        async with database.sessions() as session:
            await session.execute(text("SELECT 1"))
            acquired.set()
            await asyncio.Event().wait()

    async with asyncio.timeout(5), asyncio.TaskGroup() as tasks:
        task = tasks.create_task(hold())
        await acquired.wait()
        task.cancel()
    assert task.cancelled()
    assert await database.is_ready()


async def test_command_timeout_releases_connection(postgres_settings: Settings) -> None:
    db = Database(postgres_settings.model_copy(update={"database_command_timeout": 0.2}))
    try:
        assert await db.is_ready()
        async with asyncio.timeout(3):
            with pytest.raises(TimeoutError):
                async with db.sessions() as session:
                    await session.execute(text("SELECT pg_sleep(10)"))
        assert await db.is_ready()
    finally:
        await db.engine.dispose()


async def test_pool_timeout_then_recovery(postgres_settings: Settings) -> None:
    db = Database(postgres_settings.model_copy(update={"database_pool_timeout": 0.1}))
    try:
        async with db.engine.connect():
            async with asyncio.timeout(2):
                with pytest.raises(PoolTimeout):
                    async with db.engine.connect():
                        pytest.fail("Pool exceeded one connection")
        assert await db.is_ready()
    finally:
        await db.engine.dispose()
