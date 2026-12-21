from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated

import pytest
from fastapi import Depends, FastAPI
from httpx import ASGITransport, AsyncClient

from sluice.app import create_app
from sluice.core.config import Settings
from sluice.core.lifespan import get_settings

pytestmark = pytest.mark.api


@asynccontextmanager
async def running_client(app: FastAPI) -> AsyncIterator[AsyncClient]:
    # HTTPX's ASGI transport does not send lifespan events.
    async with (
        app.router.lifespan_context(app),
        AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client,
    ):
        yield client


@pytest.mark.usefixtures("clerk_configuration", "production_keys")
async def test_health_is_public_and_unversioned() -> None:
    app = create_app(Settings(environment="production", app_name="Private name", api_prefix="/v2"))
    async with running_client(app) as client:
        response = await client.get("/health")
        assert response.status_code == 200
        assert response.headers["content-type"] == "application/json"
        assert response.json() == {"status": "ok"}
        assert (await client.get("/v2/health")).status_code == 404


async def test_development_docs_describe_probes_and_protected_routes() -> None:
    app = create_app(Settings(app_name="Custom API", app_version="1.2.3"))
    async with running_client(app) as client:
        docs = await client.get("/docs")
        assert docs.status_code == 200
        assert "/openapi.json" in docs.text
        response = await client.get("/openapi.json")
        assert response.status_code == 200
        schema = response.json()

    assert schema["info"]["title"] == "Custom API"
    assert schema["info"]["version"] == "1.2.3"
    assert set(schema["paths"]) == {
        "/health",
        "/ready",
        "/v1/me",
        "/v1/workspaces",
        "/v1/workspaces/{id}",
        "/v1/workspaces/{id}/members",
        "/v1/workspaces/{id}/api-keys",
        "/v1/workspaces/{id}/api-keys/{key_id}",
        "/v1/applications",
        "/v1/applications/{id}",
        "/v1/applications/{id}/endpoints",
        "/v1/endpoints/{id}",
        "/v1/endpoints/{id}/rotate-secret",
        "/v1/endpoints/{id}/test",
        "/v1/events",
        "/v1/events/{id}",
        "/v1/events/{id}/deliveries",
        "/v1/deliveries",
        "/v1/deliveries/{id}",
        "/v1/deliveries/{id}/attempts",
        "/v1/deliveries/{id}/replay",
        "/v1/overview",
    }
    assert schema["paths"]["/v1/me"]["get"]["security"] == [{"ClerkSession": []}]
    readiness = schema["paths"]["/ready"]["get"]
    assert not readiness.get("security")
    assert set(readiness["responses"]) == {"200", "503"}
    assert "application/problem+json" in readiness["responses"]["503"]["content"]
    problem = readiness["responses"]["503"]["content"]["application/problem+json"]["schema"]
    assert "request_id" in problem["required"]
    assert problem["properties"]["request_id"]["type"] == "string"
    for path, status in (("/ready", "503"), ("/ready", "200"), ("/health", "200")):
        assert "X-Request-ID" in schema["paths"][path]["get"]["responses"][status]["headers"]
    assert set(schema["paths"]["/health"]) == {"get"}
    operation = schema["paths"]["/health"]["get"]
    assert not operation.get("security")
    body = operation["responses"]["200"]["content"]["application/json"]["schema"]
    model = schema["components"]["schemas"][body["$ref"].split("/")[-1]]
    assert model["required"] == ["status"]
    assert model["properties"]["status"]["const"] == "ok"


@pytest.mark.parametrize("mode", ["production", "disabled"])
@pytest.mark.usefixtures("clerk_configuration", "production_keys")
async def test_documentation_can_be_disabled(mode: str) -> None:
    settings = (
        Settings(environment="production", docs_enabled=True)
        if mode == "production"
        else Settings(docs_enabled=False)
    )
    async with running_client(create_app(settings)) as client:
        for path in ("/docs", "/redoc", "/openapi.json"):
            assert (await client.get(path)).status_code == 404
        assert (await client.get("/health")).status_code == 200


async def test_concurrent_apps_keep_independent_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SLUICE_APP_NAME", "First")
    first = create_app()
    second = create_app(Settings(environment="test", app_name="Second"))

    async def name(settings: Annotated[Settings, Depends(get_settings)]) -> str:
        return settings.app_name

    for app in (first, second):
        app.add_api_route("/name", name)

    monkeypatch.setenv("SLUICE_APP_NAME", "Changed after creation")
    async with running_client(first) as client:
        async with running_client(second) as other:
            assert first.state.database.engine is not second.state.database.engine
            assert first.state.database.sessions is not second.state.database.sessions
            assert (await client.get("/name")).json() == "First"
            assert (await other.get("/name")).json() == "Second"
        assert not hasattr(second.state, "settings")
        assert (await client.get("/name")).json() == "First"
    assert not hasattr(first.state, "settings")


@pytest.mark.usefixtures("clerk_configuration")
async def test_verifier_startup_failure_leaves_no_partial_state(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def fail_verifier(settings: Settings) -> None:
        raise RuntimeError("verifier failed")

    monkeypatch.setattr("sluice.core.lifespan.ClerkVerifier", fail_verifier)
    app = create_app(Settings(environment="test"))
    with pytest.raises(RuntimeError, match="verifier failed"):
        async with app.router.lifespan_context(app):
            pytest.fail("Startup should have failed")
    for dependency in ("settings", "outbound", "database", "verifier"):
        assert not hasattr(app.state, dependency)


async def test_lifespan_cleans_up_on_exception() -> None:
    settings = Settings(environment="test")
    app = create_app(settings)
    with pytest.raises(RuntimeError, match="interrupted"):
        async with app.router.lifespan_context(app):
            assert app.state.settings is settings
            raise RuntimeError("interrupted")
    assert not hasattr(app.state, "settings")
    assert not hasattr(app.state, "database")


def test_dashboard_openapi_prefix_and_errors() -> None:
    schema = create_app(Settings(api_prefix="/v7")).openapi()
    paths = schema["paths"]
    for path in ("/v7/me", "/v7/workspaces", "/v7/workspaces/{id}", "/v7/workspaces/{id}/members"):
        for operation in paths[path].values():
            assert operation["security"] == [{"ClerkSession": []}]
            for code in ("401", "503"):
                assert "application/problem+json" in operation["responses"][code]["content"]
    post = paths["/v7/workspaces"]["post"]
    assert {"201", "409", "422"} <= post["responses"].keys()
    assert schema["components"]["schemas"]["WorkspaceCreate"]["additionalProperties"] is False


async def test_workspace_body_bound_before_parsing() -> None:
    async def chunks() -> AsyncIterator[bytes]:
        yield b" " * 1024
        yield b"{}"

    async with running_client(create_app(Settings(webhook_body_limit=1024))) as client:
        response = await client.post("/v1/workspaces", content=chunks())
        assert response.status_code == 413
        assert response.json()["code"] == "request_too_large"
        assert response.json()["request_id"] == response.headers["x-request-id"]
