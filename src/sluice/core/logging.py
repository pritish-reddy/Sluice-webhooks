import threading

import structlog

from sluice.core.config import Settings

_configured = False
_configure_lock = threading.Lock()


def _merge_context(
    logger: object, method: str, event: structlog.types.EventDict
) -> structlog.types.EventDict:
    # HTTP events supply their own fields. Never attach arbitrary ambient request data.
    if str(event.get("event", "")).startswith("http.request."):
        return event
    return structlog.contextvars.merge_contextvars(logger, method, event)


def configure_structlog(settings: Settings) -> None:
    """Configure process-wide structlog once for repeated application factories."""
    global _configured
    with _configure_lock:
        if _configured:
            return
        renderer: structlog.types.Processor = (
            structlog.dev.ConsoleRenderer(colors=True)
            if settings.environment != "production"
            else structlog.processors.JSONRenderer()
        )
        structlog.configure(
            processors=[
                _merge_context,
                structlog.processors.add_log_level,
                structlog.processors.TimeStamper(fmt="iso", utc=True),
                renderer,
            ],
            wrapper_class=structlog.make_filtering_bound_logger(20),
            logger_factory=structlog.PrintLoggerFactory(),
            cache_logger_on_first_use=False,
        )
        _configured = True
