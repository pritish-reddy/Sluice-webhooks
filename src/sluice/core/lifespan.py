import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request

from sluice.core.config import Settings
from sluice.db.engine import Database


@asynccontextmanager
async def lifespan(app: FastAPI, *, settings: Settings) -> AsyncIterator[None]:
    """Publish app-local dependencies only while the application is running."""
    # Loading a TLS trust store can involve filesystem I/O. Connections stay lazy.
    database = await asyncio.to_thread(Database, settings)
    app.state.settings = settings
    app.state.database = database
    try:
        yield
    finally:
        del app.state.database
        del app.state.settings
        await database.engine.dispose()


def get_settings(request: Request) -> Settings:
    """Resolve the running application's settings without reloading the environment."""
    settings: Settings = request.app.state.settings
    return settings
