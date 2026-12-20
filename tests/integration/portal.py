"""Exercise HTTP requests against independently committed, isolated PostgreSQL state."""

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import Literal

from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from sluice.db.engine import Database
from tests.signing import SigningKey


@dataclass
class Portal:
    app: FastAPI
    client: AsyncClient
    db: Database
    signer: SigningKey

    def headers(self, subject: str = "user_one") -> dict[str, str]:
        return {"Authorization": "Bearer " + self.signer.token(sub=subject)}

    async def count(
        self, table: Literal["users", "auth_identities", "workspaces", "workspace_members"]
    ) -> int:
        async with self.db.engine.connect() as conn:
            return int((await conn.execute(text(f"SELECT count(*) FROM {table}"))).scalar_one())


async def verify_target(conn: AsyncConnection) -> None:
    result = await conn.execute(text("SELECT current_database(), current_user, inet_server_port()"))
    assert result.one() == ("sluice_test", "sluice_test", 55433)


@asynccontextmanager
async def competing_inserts(
    db: Database, table: Literal["auth_identities", "workspaces"]
) -> AsyncIterator[asyncio.TaskGroup]:
    """Allow both reads, then wait until two physical sessions are blocked on writes."""
    async with asyncio.timeout(10), asyncio.TaskGroup() as tasks:
        async with db.engine.begin() as observer:
            await observer.execute(text(f"LOCK TABLE {table} IN SHARE MODE"))
            yield tasks
            waiters = text("""
                SELECT count(DISTINCT pid) FROM pg_locks
                WHERE relation = CAST(:table AS regclass)
                AND database = (SELECT oid FROM pg_database WHERE datname=current_database())
                AND mode = 'RowExclusiveLock' AND NOT granted
            """)
            while True:
                if await observer.scalar(waiters, {"table": table}) == 2:
                    break
                await asyncio.sleep(0.01)
        # Releasing the observer lock lets both requests compete before the group joins.
