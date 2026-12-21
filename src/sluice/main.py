from fastapi import FastAPI

from sluice.app import create_app
from sluice.core.config import Settings


def build_app() -> FastAPI:
    """Uvicorn factory. Only the server entry point opts into a local .env file."""
    settings = Settings(_env_file=".env")
    if settings.environment == "production":
        origin = ("https://sluice.site",)
        if settings.cors_allowed_origins != origin or settings.clerk_authorized_parties != origin:
            raise ValueError(
                "Configure production CORS and Clerk exclusively for https://sluice.site"
            )
    return create_app(settings)
