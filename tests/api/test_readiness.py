import asyncio
import socket

import pytest
from httpx import ASGITransport, AsyncClient
from pydantic import SecretStr

from sluice.app import create_app
from sluice.core.config import Settings

pytestmark = pytest.mark.api


@pytest.mark.parametrize("stall", [False, True], ids=["refused", "stalled-handshake"])
async def test_unreachable_database_is_bounded_and_safe(stall: bool) -> None:
    # A reserved loopback port either refuses TCP or holds the handshake open.
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        if stall:
            listener.listen()
        port = listener.getsockname()[1]
        settings = Settings(
            database_url=SecretStr(f"postgresql+asyncpg://test:synthetic@127.0.0.1:{port}/unit"),
            database_ssl_mode="disable",
            database_readiness_timeout=0.15,
        )
        app = create_app(settings)
        async with (
            app.router.lifespan_context(app),
            AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client,
        ):
            async with asyncio.timeout(2):
                response = await client.get("/ready")
            assert response.status_code == 503
            assert response.json()["code"] == "database_unavailable"
            assert response.json()["request_id"] == response.headers["x-request-id"]
            assert "127.0.0.1" not in response.text
            assert "synthetic" not in response.text
            assert (await client.get("/health")).json() == {"status": "ok"}
            assert app.state.database.engine.pool.checkedout() == 0
