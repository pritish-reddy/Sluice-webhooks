import asyncio
from datetime import UTC, datetime
from uuid import uuid4

import httpx
import pytest
from cryptography.fernet import Fernet
from pydantic import SecretStr

from sluice.core.config import Settings
from sluice.webhooks import transport
from sluice.webhooks.transport import Blocked, Outbound, public

pytestmark = pytest.mark.unit


@pytest.mark.parametrize(
    "ip",
    [
        "127.0.0.1",
        "::1",
        "169.254.169.254",
        "10.0.0.1",
        "100.64.0.1",
        "224.0.0.1",
        "fc00::1",
        "::ffff:127.0.0.1",
        "2001:db8::1",
        "64:ff9b::a00:1",
        "192.0.2.1",
    ],
)
def test_reject_ip(ip: str) -> None:
    assert not public(ip)


def configured(url: str) -> Outbound:
    return Outbound(
        Settings(
            environment="production",
            webhook_destinations=(url,),
            webhook_encryption_key=SecretStr(Fernet.generate_key().decode()),
            webhook_timeout=0.3,
        )
    )


@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1:9090/",
        "https://me:pwd@example.com/",
        "https://example.com:8443/",
        "https://example.com/?token=hidden",
        "https://example.com/#x",
        "http://example.com/",
    ],
)
async def test_invalid_destinations(url: str) -> None:
    with pytest.raises(Blocked):
        await configured(url).pin(url)


async def test_pin_and_revalidate(monkeypatch: pytest.MonkeyPatch) -> None:
    url = "https://receiver.example/hook"
    out = configured(url)
    answers = ["1.1.1.1"]
    calls = []

    async def resolve(host: str, port: int) -> list[str]:
        assert host == "receiver.example" and port == 443
        return answers.copy()

    async def send(self: object, request: httpx.Request) -> httpx.Response:
        calls.append(request)
        assert request.url.host == "1.1.1.1"
        assert request.extensions["sni_hostname"] == request.headers["host"] == "receiver.example"
        return httpx.Response(
            302, headers={"location": "http://localhost/"}, stream=httpx.ByteStream(b"")
        )

    monkeypatch.setattr(transport, "resolve", resolve)
    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", send)
    await out.check(url)
    with pytest.raises(Blocked):
        await out.pin(url + "/other")
    args = (url, uuid4(), b"{}", b"x" * 32, datetime.now(UTC))
    assert (await out.send(*args)).code == 302
    answers.append("::1")
    assert (await out.send(*args)).failure == "destination_blocked"
    assert len(calls) == 1
    answers[:] = ["2606:4700:4700::1111"]
    assert (await out.pin(url))[0].host == answers[0]

    async def slow(self: object, request: httpx.Request) -> httpx.Response:
        await asyncio.sleep(2)
        raise AssertionError

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", slow)
    assert (await out.send(*args)).failure == "timeout"
