from functools import partial

from fastapi import FastAPI

from sluice.core.config import Settings
from sluice.core.lifespan import lifespan
from sluice.health.router import router as health_router


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build an independent application from injected settings or the process environment."""
    if settings is None:
        settings = Settings()

    show_docs = settings.docs_enabled and settings.environment != "production"
    app = FastAPI(
        title=settings.app_name,
        description="Outbound webhook infrastructure for SaaS teams. Liveness and PostgreSQL readiness probes.",
        version=settings.app_version,
        debug=settings.debug,
        openapi_url="/openapi.json" if show_docs else None,
        lifespan=partial(lifespan, settings=settings),
    )
    # Probes stay outside the version prefix reserved for future business routes.
    app.include_router(health_router)
    return app
