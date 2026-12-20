import asyncio
import time
from contextvars import ContextVar
from uuid import uuid4

import structlog
import structlog.contextvars
from starlette.types import ASGIApp, Message, Receive, Scope, Send

REQUEST_ID_HEADER = "X-Request-ID"
_request_id: ContextVar[str | None] = ContextVar("sluice_request_id", default=None)


def get_request_id() -> str | None:
    return _request_id.get()


def _response_headers(headers: list[tuple[bytes, bytes]]) -> list[tuple[bytes, bytes]]:
    filtered = [
        (key, value)
        for key, value in headers
        if key.lower() != REQUEST_ID_HEADER.lower().encode("ascii")
    ]
    return filtered


class RequestContextMiddleware:
    """Pure ASGI middleware for correlation, timing and safe logging."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        request_id = f"req_{uuid4().hex}"
        structlog_tokens = structlog.contextvars.bind_contextvars(request_id=request_id)
        token = _request_id.set(request_id)
        state = scope.setdefault("state", {})
        state["request_id"] = request_id
        started = time.perf_counter()
        status_code: int | None = None
        event = "http.request.interrupted"

        async def send_with_context(message: Message) -> None:
            nonlocal status_code, event
            if message["type"] == "http.response.start":
                headers = _response_headers(list(message.get("headers", [])))
                headers.append(
                    (REQUEST_ID_HEADER.lower().encode("ascii"), request_id.encode("ascii"))
                )
                message["headers"] = headers
            await send(message)
            if message["type"] == "http.response.start":
                status_code = message["status"]
            elif message["type"] == "http.response.body" and not message.get("more_body", False):
                event = "http.request.completed"

        try:
            await self.app(scope, receive, send_with_context)
        except asyncio.CancelledError:
            event = "http.request.cancelled"
            raise
        finally:
            duration_ms = (time.perf_counter() - started) * 1000
            try:
                route_template = getattr(scope.get("route"), "path", None)
                logger = structlog.get_logger("sluice.http")
                logger.info(
                    event,
                    request_id=request_id,
                    method=str(scope.get("method", "")),
                    route_template=route_template,
                    http_status=status_code,
                    duration_ms=round(duration_ms, 3),
                )
            except Exception:
                pass
            finally:
                structlog.contextvars.reset_contextvars(**structlog_tokens)
                _request_id.reset(token)
