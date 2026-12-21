import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request

from sluice.core.config import Settings
from sluice.db.engine import Database
from sluice.identity.verifier import ClerkVerifier
from sluice.webhooks.transport import Outbound


@asynccontextmanager
async def lifespan(app: FastAPI, *, settings: Settings) -> AsyncIterator[None]:
    """Publish app-local dependencies only while the application is running."""
    verifier = ClerkVerifier(settings) if settings.clerk_issuer else None
    # Loading a TLS trust store can involve filesystem I/O. Connections stay lazy.
    outbound = await asyncio.to_thread(Outbound, settings)
    database = await asyncio.to_thread(Database, settings)
    app.state.outbound = outbound
    app.state.settings = settings
    app.state.database = database
    app.state.verifier = verifier
    try:
        yield
    finally:
        del app.state.outbound
        del app.state.verifier
        del app.state.database
        del app.state.settings
        await database.engine.dispose()


def get_settings(request: Request) -> Settings:
    """Resolve the running application's settings without reloading the environment."""
    settings: Settings = request.app.state.settings
    return settings
