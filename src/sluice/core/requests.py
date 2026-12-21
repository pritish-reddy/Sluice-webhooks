"""Read a bounded JSON request before FastAPI parses the body."""

import json
from collections.abc import Callable, Coroutine
from http import HTTPStatus
from typing import Any

from fastapi import Request, Response
from fastapi.routing import APIRoute
from starlette.types import Message

from sluice.core.errors import SluiceError


def error(status: int, code: str) -> SluiceError:
    return SluiceError(
        status=status,
        code=code,
        title=HTTPStatus(status).phrase,
        detail=code.replace("_", " ").capitalize() + ".",
        headers={"WWW-Authenticate": "Bearer"} if status == 401 else None,
    )


def validate_json(value: Any, depth: int = 0) -> None:
    if depth > 32 or (isinstance(value, str) and "\x00" in value):
        raise ValueError
    if isinstance(value, dict):
        for key, item in value.items():
            validate_json(key, depth + 1)
            validate_json(item, depth + 1)
    elif isinstance(value, list):
        for item in value:
            validate_json(item, depth + 1)


class BoundedRoute(APIRoute):
    def get_route_handler(self) -> Callable[[Request], Coroutine[Any, Any, Response]]:
        handler = super().get_route_handler()

        async def bounded(request: Request) -> Response:
            if len(request.headers.getlist("x-workspace-id")) > 1:
                raise error(422, "ambiguous_workspace")
            if request.method not in {"POST", "PATCH"}:
                return await handler(request)
            limit = request.app.state.settings.webhook_body_limit
            data = bytearray()
            async for chunk in request.stream():
                if len(data) + len(chunk) > limit:
                    raise error(413, "request_too_large")
                data.extend(chunk)

            # JSONB rejects embedded NULs and non-finite numbers. Bound nesting before validation.
            if data:
                try:
                    value = json.loads(data.decode("utf-8"))
                    validate_json(value)
                    json.dumps(value, ensure_ascii=False, allow_nan=False).encode()
                except ValueError, RecursionError, OverflowError:
                    raise error(422, "invalid_json") from None

            async def receive() -> Message:
                return {"type": "http.request", "body": bytes(data), "more_body": False}

            return await handler(Request(request.scope, receive))

        return bounded
