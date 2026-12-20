from functools import partial

from fastapi import FastAPI
from starlette.middleware.cors import CORSMiddleware

from sluice.core.config import Settings
from sluice.core.errors import ErrorRenderingMiddleware, problem_responses, register_error_handlers
from sluice.core.lifespan import lifespan
from sluice.core.logging import configure_structlog
from sluice.core.middleware import REQUEST_ID_HEADER, RequestContextMiddleware
from sluice.health.router import router as health_router
from sluice.identity.router import router as identity_router
from sluice.webhooks import credentials, delivery, history, resources
from sluice.workspaces.router import router as workspace_router


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build an independent application from injected settings or the process environment."""
    if settings is None:
        settings = Settings()

    if settings.environment == "production" and not settings.clerk_issuer:
        raise ValueError("Production requires Clerk authentication settings")

    show_docs = settings.docs_enabled and settings.environment != "production"
    app = FastAPI(
        title=settings.app_name,
        description="Sluice dashboard API and public probes.",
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
    # Probes stay outside the business route prefix.
    app.include_router(health_router)
    app.include_router(identity_router, prefix=settings.api_prefix)
    app.include_router(workspace_router, prefix=settings.api_prefix)
    for feature in (credentials, resources, delivery, history):
        app.include_router(
            feature.router,
            prefix=settings.api_prefix,
            responses=problem_responses(401, 403, 404, 409, 413, 422, 503),
        )
    return app
