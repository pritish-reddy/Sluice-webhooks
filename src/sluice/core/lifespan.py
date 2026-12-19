from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request

from sluice.core.config import Settings


@asynccontextmanager
async def lifespan(app: FastAPI, *, settings: Settings) -> AsyncIterator[None]:
    """Publish app-local dependencies only while the application is running."""
    app.state.settings = settings
    try:
        yield
    finally:
        del app.state.settings


def get_settings(request: Request) -> Settings:
    """Resolve the running application's settings without reloading the environment."""
    settings: Settings = request.app.state.settings
    return settings
