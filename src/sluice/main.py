from fastapi import FastAPI

from sluice.app import create_app
from sluice.core.config import Settings


def build_app() -> FastAPI:
    """Uvicorn factory. Only the server entry point opts into a local .env file."""
    return create_app(Settings(_env_file=".env"))
