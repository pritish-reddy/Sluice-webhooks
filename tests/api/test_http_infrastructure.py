import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

import pytest
import structlog
import structlog.contextvars
from fastapi import HTTPException, Query
from fastapi.responses import StreamingResponse
from httpx import ASGITransport, AsyncClient
from structlog.testing import capture_logs

from sluice.app import create_app
from sluice.core.config import Settings
from sluice.core.errors import SluiceError
from sluice.core.middleware import get_request_id

pytestmark = pytest.mark.api


@asynccontextmanager
async def running_client(app) -> AsyncIterator[AsyncClient]:
    async with (
        app.router.lifespan_context(app),
        AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client,
    ):
        yield client


def add_test_routes(app) -> None:
    @app.get("/test/request-id")
    async def request_id() -> dict[str, str]:
        assert get_request_id() is not None
        return {"request_id": get_request_id() or ""}

    @app.get("/test/validation")
    async def validation(value: int = Query()) -> dict[str, int]:
        return {"value": value}

    @app.get("/test/application-error")
    async def application_error() -> None:
        raise SluiceError(
            status=409,
            code="synthetic_conflict",
            title="Conflict",
            detail="A synthetic conflict occurred.",
            headers={"X-Synthetic": "preserved"},
        )

    @app.get("/test/http-error")
    async def http_error() -> None:
        raise HTTPException(
            status_code=401,
            detail="Authentication required",
            headers={"WWW-Authenticate": "Bearer"},
        )

    @app.get("/test/unexpected")
    async def unexpected() -> None:
        raise RuntimeError("secret-token RAW_DATABASE_DETAILS /private/app.py")

    @app.post("/test/method")
    async def post_only() -> dict[str, str]:
        return {"ok": "yes"}

    @app.get("/test/stream")
    async def stream() -> StreamingResponse:
        async def chunks():
            yield b"first"
            raise RuntimeError("stream-failed-secret")

        return StreamingResponse(chunks())

    @app.get("/test/log-context")
    async def log_context() -> dict[str, Any]:
        context = structlog.contextvars.get_contextvars()
        structlog.get_logger("business").info("route-business-log")
        return context


async def test_request_ids_are_unique_safe_and_available_in_errors() -> None:
    app = create_app(Settings(environment="test"))
    add_test_routes(app)
    async with running_client(app) as client:
        first = await client.get("/test/request-id", headers={"X-Request-ID": "bad\r\nvalue"})
        second = await client.get("/test/request-id")
        error = await client.get("/test/application-error")

    assert first.status_code == 200
    assert second.status_code == 200
    assert first.headers["x-request-id"].startswith("req_")
    assert "\r" not in first.headers["x-request-id"]
    assert first.headers["x-request-id"] != second.headers["x-request-id"]
    assert first.json()["request_id"] == first.headers["x-request-id"]
    assert second.json()["request_id"] == second.headers["x-request-id"]
    assert error.headers["x-request-id"].startswith("req_")
    assert error.json()["request_id"] == error.headers["x-request-id"]
    assert error.headers["x-synthetic"] == "preserved"


async def test_request_ids_are_isolated_for_concurrent_requests() -> None:
    app = create_app(Settings(environment="test"))
    add_test_routes(app)
    async with running_client(app) as client:
        responses = await asyncio.gather(*(client.get("/test/request-id") for _ in range(12)))
    ids = [response.headers["x-request-id"] for response in responses]
    assert len(set(ids)) == 12
    assert all(
        response.json()["request_id"] == response.headers["x-request-id"] for response in responses
    )


async def test_problem_responses_cover_validation_http_and_unexpected_errors() -> None:
    app = create_app(Settings(environment="test"))
    add_test_routes(app)
    async with running_client(app) as client:
        missing = await client.get("/test/validation")
        not_found = await client.get("/missing")
        method = await client.get("/test/method")
        auth = await client.get("/test/http-error")
        unexpected = await client.get("/test/unexpected")

    for response in (missing, not_found, method, auth, unexpected):
        assert response.headers["content-type"].startswith("application/problem+json")
        assert response.headers["x-request-id"].startswith("req_")
        assert response.json()["status"] == response.status_code
        assert response.json()["request_id"] == response.headers["x-request-id"]

    assert missing.status_code == 422
    assert "secret" not in missing.text.lower()
    assert not_found.status_code == 404
    assert method.status_code == 405
    assert auth.status_code == 401
    assert auth.headers["www-authenticate"] == "Bearer"
    assert unexpected.status_code == 500
    assert "secret-token" not in unexpected.text
    assert "RAW_DATABASE_DETAILS" not in unexpected.text
    assert "/private/app.py" not in unexpected.text


async def test_request_completion_logging_is_structured_and_non_sensitive() -> None:
    app = create_app(Settings(environment="test"))
    add_test_routes(app)
    with capture_logs() as logs:
        async with running_client(app) as client:
            response = await client.get(
                "/test/request-id?token=synthetic-secret&cookie=session-secret",
                headers={"Authorization": "Bearer synthetic-token", "Cookie": "session=secret"},
            )

    completion = next(item for item in logs if item["event"] == "http.request.completed")
    assert completion["method"] == "GET"
    assert completion["http_status"] == 200
    assert completion["request_id"] == response.headers["x-request-id"]
    assert completion["duration_ms"] >= 0
    assert "Authorization" not in str(completion)
    assert "synthetic-secret" not in str(completion)
    assert "synthetic-token" not in str(completion)
    assert "session-secret" not in str(completion)


async def test_cors_allowed_disallowed_preflight_and_error_behavior() -> None:
    app = create_app(
        Settings(
            environment="production",
            cors_allowed_origins=("https://dashboard.example",),
        )
    )
    add_test_routes(app)
    async with running_client(app) as client:
        allowed = await client.get("/health", headers={"Origin": "https://dashboard.example"})
        disallowed = await client.get("/health", headers={"Origin": "https://attacker.example"})
        preflight = await client.options(
            "/test/application-error",
            headers={
                "Origin": "https://dashboard.example",
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "authorization,content-type",
            },
        )
        cors_error = await client.get("/missing", headers={"Origin": "https://dashboard.example"})

    assert allowed.headers["access-control-allow-origin"] == "https://dashboard.example"
    assert allowed.headers["access-control-expose-headers"] == "X-Request-ID"
    assert "access-control-allow-origin" not in disallowed.headers
    assert preflight.status_code == 200
    assert preflight.headers["access-control-allow-origin"] == "https://dashboard.example"
    assert cors_error.status_code == 404
    assert cors_error.headers["access-control-allow-origin"] == "https://dashboard.example"


def test_cors_and_production_configuration() -> None:
    settings = Settings(
        environment="production",
        cors_allowed_origins=("https://dashboard.example",),
    )
    assert settings.cors_allowed_origins == ("https://dashboard.example",)
    with pytest.raises(ValueError, match="HTTPS"):
        Settings(
            environment="production",
            cors_allowed_origins=("http://dashboard.example",),
        )


async def test_unexpected_and_explicit_http_500_are_visible_to_allowed_origin() -> None:
    app = create_app(
        Settings(
            environment="production",
            cors_allowed_origins=("https://dashboard.example",),
        )
    )

    @app.get("/test/runtime")
    async def runtime() -> None:
        raise RuntimeError("secret-token RAW_DATABASE_DETAILS")

    @app.get("/test/http-500")
    async def http_500() -> None:
        raise HTTPException(status_code=500, detail="postgresql://secret@host/db")

    async with running_client(app) as client:
        runtime = await client.get(
            "/test/runtime",
            headers={"Origin": "https://dashboard.example"},
        )
        http_500 = await client.get(
            "/test/http-500",
            headers={"Origin": "https://dashboard.example"},
        )
        disallowed = await client.get(
            "/test/runtime",
            headers={"Origin": "https://attacker.example"},
        )
        no_origin = await client.get("/test/runtime")

    for response in (runtime, http_500):
        assert response.status_code == 500
        assert response.headers["access-control-allow-origin"] == "https://dashboard.example"
        assert response.headers["x-request-id"] == response.json()["request_id"]
        assert "secret-token" not in response.text
        assert "RAW_DATABASE_DETAILS" not in response.text
        assert "postgresql://" not in response.text

    assert "access-control-allow-origin" not in disallowed.headers
    assert "access-control-allow-origin" not in no_origin.headers
    assert disallowed.headers["x-request-id"] == disallowed.json()["request_id"]
    assert no_origin.headers["x-request-id"] == no_origin.json()["request_id"]


@pytest.mark.parametrize(
    "detail",
    [
        "postgresql+asyncpg://user:secret@host/db",
        "Bearer synthetic-token",
        "api_key=synthetic-key",
        "/private/internal/app.py",
        "SELECT * FROM credentials",
        {"password": "synthetic", "token": "synthetic"},
        ["synthetic-secret", "/private/path"],
        "arbitrary secret text",
    ],
)
async def test_http_exception_detail_never_reflects_arbitrary_values(detail: object) -> None:
    app = create_app(Settings(environment="test"))

    @app.get("/test/detail")
    async def detail_route() -> None:
        raise HTTPException(status_code=400, detail=detail)

    async with running_client(app) as client:
        response = await client.get("/test/detail")

    assert response.status_code == 400
    assert response.headers["content-type"].startswith("application/problem+json")
    assert response.headers["x-request-id"] == response.json()["request_id"]
    assert "synthetic" not in response.text
    assert "postgresql" not in response.text
    assert "secret" not in response.text.lower()
    assert "/private/" not in response.text
    assert "SELECT" not in response.text


@pytest.mark.parametrize("status", [400, 401, 403, 409, 422, 429, 500])
async def test_safe_http_exception_statuses(status: int) -> None:
    app = create_app(Settings(environment="test"))

    @app.get("/test/status")
    async def status_route() -> None:
        raise HTTPException(
            status_code=status,
            detail="postgresql://user:secret@host/db",
            headers={
                "Allow": "GET, POST",
                "Retry-After": "30",
                "WWW-Authenticate": "Bearer",
            },
        )

    async with running_client(app) as client:
        response = await client.get("/test/status")

    assert response.status_code == status
    assert response.headers["allow"] == "GET, POST"
    assert response.headers["retry-after"] == "30"
    assert response.headers["www-authenticate"] == "Bearer"
    assert "postgresql" not in response.text
    assert response.headers["x-request-id"] == response.json()["request_id"]


async def test_application_log_inherits_request_id_and_context_is_restored() -> None:
    app = create_app(Settings(environment="test"))
    add_test_routes(app)

    with structlog.contextvars.bound_contextvars(existing="preserved"):
        with capture_logs(processors=[structlog.contextvars.merge_contextvars]) as logs:
            async with running_client(app) as client:
                successful = await client.get("/test/log-context")
                failed = await client.get("/test/unexpected")

        restored_context = structlog.contextvars.get_contextvars()

    assert successful.status_code == 200
    assert successful.json()["request_id"] == successful.headers["x-request-id"]
    assert restored_context == {"existing": "preserved"}
    assert "request_id" not in restored_context

    business = [item for item in logs if item["event"] == "route-business-log"]
    completion = [item for item in logs if item["event"] == "http.request.completed"]
    assert len(business) == 1
    assert business[0]["request_id"] == successful.headers["x-request-id"]
    assert len(completion) == 2
    assert {item["request_id"] for item in completion} == {
        successful.headers["x-request-id"],
        failed.headers["x-request-id"],
    }


async def test_overlapping_application_logs_keep_distinct_request_ids() -> None:
    app = create_app(Settings(environment="test"))
    add_test_routes(app)

    with capture_logs(processors=[structlog.contextvars.merge_contextvars]) as logs:
        async with running_client(app) as client:
            responses = await asyncio.gather(*(client.get("/test/log-context") for _ in range(8)))

    business = [item for item in logs if item["event"] == "route-business-log"]
    completion = [item for item in logs if item["event"] == "http.request.completed"]
    response_ids = {response.headers["x-request-id"] for response in responses}
    assert len(response_ids) == 8
    assert {item["request_id"] for item in business} == response_ids
    assert {item["request_id"] for item in completion} == response_ids


async def test_cancellation_propagates_and_cleans_request_context() -> None:
    app = create_app(Settings(environment="test"))
    app.middleware_stack = app.build_middleware_stack()
    entered = asyncio.Event()
    cancelled = asyncio.Event()

    @app.get("/test/cancel")
    async def cancel_route() -> None:
        entered.set()
        try:
            await asyncio.Event().wait()
        except asyncio.CancelledError:
            cancelled.set()
            raise

    scope = {
        "type": "http",
        "asgi": {"version": "3.0", "spec_version": "2.3"},
        "http_version": "1.1",
        "method": "GET",
        "scheme": "http",
        "path": "/test/cancel",
        "raw_path": b"/test/cancel",
        "query_string": b"",
        "root_path": "",
        "headers": [],
        "client": ("test", 123),
        "server": ("test", 80),
    }
    messages: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(message: dict[str, Any]) -> None:
        messages.append(message)

    task = asyncio.create_task(app(scope, receive, send))
    await entered.wait()
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task

    assert cancelled.is_set()
    assert messages == []
    assert get_request_id() is None
    assert "request_id" not in structlog.contextvars.get_contextvars()


async def test_streaming_failure_has_one_start_and_no_problem_append() -> None:
    app = create_app(Settings(environment="test"))
    add_test_routes(app)
    app.middleware_stack = app.build_middleware_stack()

    scope = {
        "type": "http",
        "asgi": {"version": "3.0", "spec_version": "2.3"},
        "http_version": "1.1",
        "method": "GET",
        "scheme": "http",
        "path": "/test/stream",
        "raw_path": b"/test/stream",
        "query_string": b"",
        "root_path": "",
        "headers": [],
        "client": ("test", 123),
        "server": ("test", 80),
    }
    messages: list[dict[str, Any]] = []
    request_received = False

    async def receive() -> dict[str, Any]:
        nonlocal request_received
        if not request_received:
            request_received = True
            return {"type": "http.request", "body": b"", "more_body": False}
        await asyncio.Event().wait()
        return {"type": "http.disconnect"}

    async def send(message: dict[str, Any]) -> None:
        messages.append(message)

    with pytest.raises(RuntimeError, match="stream-failed-secret"):
        await app(scope, receive, send)

    starts = [message for message in messages if message["type"] == "http.response.start"]
    bodies = [message for message in messages if message["type"] == "http.response.body"]
    assert len(starts) == 1
    assert starts[0]["status"] == 200
    assert b"first" in b"".join(message.get("body", b"") for message in bodies)
    assert b"stream-failed-secret" not in b"".join(message.get("body", b"") for message in bodies)
    assert b'"type":"urn:sluice:problem' not in b"".join(
        message.get("body", b"") for message in bodies
    )
    assert get_request_id() is None
    assert "request_id" not in structlog.contextvars.get_contextvars()


async def test_failing_completion_logger_does_not_mask_context_cleanup(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    app = create_app(Settings(environment="test"))
    add_test_routes(app)

    class FailingLogger:
        def info(self, *args: object, **kwargs: object) -> None:
            raise RuntimeError("logger-failed")

    monkeypatch.setattr(
        "sluice.core.middleware.structlog.get_logger", lambda *args: FailingLogger()
    )

    async with running_client(app) as client:
        response = await client.get("/test/request-id")

    assert response.status_code == 200
    assert get_request_id() is None
    assert "request_id" not in structlog.contextvars.get_contextvars()
