import asyncio
import time
from contextvars import ContextVar, Token
from uuid import uuid4

import structlog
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
        token: Token[str | None] = _request_id.set(request_id)
        state = scope.setdefault("state", {})
        state["request_id"] = request_id
        started = time.perf_counter()
        status_code = 500
        response_started = False
        logger = structlog.get_logger("sluice.http")

        async def send_with_context(message: Message) -> None:
            nonlocal status_code, response_started
            if message["type"] == "http.response.start":
                status_code = int(message["status"])
                response_started = True
                headers = _response_headers(list(message.get("headers", [])))
                headers.append(
                    (REQUEST_ID_HEADER.lower().encode("ascii"), request_id.encode("ascii"))
                )
                message["headers"] = headers
            await send(message)

        try:
            await self.app(scope, receive, send_with_context)
        except asyncio.CancelledError:
            raise
        except BaseException as exc:
            if not response_started:
                status_code = 500
                await send(
                    {
                        "type": "http.response.start",
                        "status": 500,
                        "headers": [
                            (b"content-type", b"application/problem+json"),
                            (REQUEST_ID_HEADER.lower().encode("ascii"), request_id.encode("ascii")),
                        ],
                    }
                )
                await send(
                    {
                        "type": "http.response.body",
                        "body": (
                            '{"type":"urn:sluice:problem:internal_error",'
                            '"title":"Internal Server Error","status":500,'
                            '"detail":"An unexpected error occurred.",'
                            '"code":"internal_error","request_id":"' + request_id + '"}'
                        ).encode("utf-8"),
                    }
                )
            else:
                raise exc
        finally:
            duration_ms = (time.perf_counter() - started) * 1000
            route = scope.get("route")
            route_template = getattr(route, "path", None)
            logger.info(
                "http.request.completed",
                request_id=request_id,
                method=str(scope.get("method", "")),
                route_template=route_template,
                http_status=status_code,
                duration_ms=round(duration_ms, 3),
            )
            _request_id.reset(token)
