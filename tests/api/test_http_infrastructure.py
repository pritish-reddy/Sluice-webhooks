import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import pytest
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
