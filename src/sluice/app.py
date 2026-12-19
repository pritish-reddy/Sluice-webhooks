from functools import partial

from fastapi import FastAPI
from starlette.middleware.cors import CORSMiddleware

from sluice.core.config import Settings
from sluice.core.errors import ErrorRenderingMiddleware, register_error_handlers
from sluice.core.lifespan import lifespan
from sluice.core.logging import configure_structlog
from sluice.core.middleware import REQUEST_ID_HEADER, RequestContextMiddleware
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
    configure_structlog(settings)
    register_error_handlers(app)
    app.add_middleware(ErrorRenderingMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_allowed_origins),
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"],
        allow_headers=["Authorization", "Content-Type", "X-Workspace-Id", "X-Request-ID"],
        expose_headers=[REQUEST_ID_HEADER],
    )
    app.add_middleware(RequestContextMiddleware)
    # Probes stay outside the version prefix reserved for future business routes.
    app.include_router(health_router)
    return app
