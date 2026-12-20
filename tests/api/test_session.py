import httpx
import pytest
from structlog.testing import capture_logs
from tests.signing import SigningKey

from sluice.app import create_app
from sluice.core.config import Settings
from sluice.identity.verifier import ClerkVerifier

pytestmark = pytest.mark.api


@pytest.mark.parametrize("auth", [None, "Basic invalid", "Bearer ", "Bearer broken"])
@pytest.mark.usefixtures("clerk_configuration")
async def test_unauthorized(auth: str | None) -> None:
    app = create_app(Settings())
    headers = {"Authorization": auth} if auth else {}
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client,
    ):
        result = await client.get("/v1/me", headers=headers)
        assert app.state.database.engine.pool.checkedout() == 0
    assert result.status_code == 401
    assert result.headers["www-authenticate"] == "Bearer"
    assert result.json()["request_id"] == result.headers["x-request-id"]


@pytest.mark.usefixtures("clerk_configuration")
@pytest.mark.parametrize("outage", [True, False])
async def test_verification_error_is_safe_and_correlated(outage: bool) -> None:
    origin = "https://dashboard.example"
    settings = Settings(cors_allowed_origins=(origin,), api_prefix="/v2")
    app = create_app(settings)
    signer = SigningKey()
    token = signer.token(azp="https://other.example")

    def fetch(request: httpx.Request) -> httpx.Response:
        assert app.state.database.engine.pool.checkedout() == 0
        if outage:
            raise httpx.ReadTimeout("synthetic-diagnostic")
        return httpx.Response(200, json={"keys": [signer.public]})

    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://test",
        ) as client,
    ):
        app.state.verifier = ClerkVerifier(settings, transport=httpx.MockTransport(fetch))
        with capture_logs() as logs:
            result = await client.get(
                "/v2/me", headers={"Origin": origin, "Authorization": f"Bearer {token}"}
            )
    assert result.status_code == (503 if outage else 401)
    assert result.headers["access-control-allow-origin"] == origin
    assert result.json()["request_id"] == result.headers["x-request-id"]
    assert result.headers["content-type"] == "application/problem+json"
    for secret in (token, "synthetic-diagnostic", "user_one", "sess_one"):
        assert secret not in result.text + str(logs)


@pytest.mark.usefixtures("clerk_configuration")
async def test_database_connect_failure_is_sanitized() -> None:
    settings = Settings()
    app = create_app(settings)
    signer = SigningKey()
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client,
    ):
        app.state.verifier = signer.verifier(settings)
        result = await client.get("/v1/me", headers={"Authorization": "Bearer " + signer.token()})
        assert app.state.database.engine.pool.checkedout() == 0
    assert result.status_code == 503
    assert result.json()["code"] == "database_unavailable"
    assert "127.0.0.1" not in result.text


async def test_unconfigured_verifier_never_grants_access() -> None:
    app = create_app(Settings())
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client,
    ):
        response = await client.get(
            "/v1/workspaces", headers={"Authorization": "Bearer unavailable"}
        )
        assert response.status_code == 503
        assert response.json()["code"] == "verification_unavailable"
        assert (await client.get("/health")).status_code == 200
        assert app.state.database.engine.pool.checkedout() == 0
