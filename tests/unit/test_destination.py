import asyncio
import socket
from datetime import UTC, datetime
from uuid import uuid4

import httpx
import pytest
from cryptography.fernet import Fernet
from pydantic import SecretStr

from sluice.core.config import Settings
from sluice.core.errors import SluiceError
from sluice.webhooks import transport
from sluice.webhooks.transport import Blocked, Outbound, destination_allowed, public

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


def configured(*urls: str) -> Outbound:
    return Outbound(
        Settings(
            environment="production",
            webhook_destinations=urls,
            webhook_encryption_key=SecretStr(Fernet.generate_key().decode()),
            webhook_timeout=0.3,
        )
    )


@pytest.mark.parametrize(
    ("url", "configured_urls", "allowed"),
    [
        ("https://receiver.example/hook", ("https://Receiver.Example./",), True),
        ("https://receiver.example/hook", ("receiver.example.",), True),
        ("https://receiver.example/hook", ("http://receiver.example",), False),
        ("https://receiver.example/hook", ("receiver.example/path",), False),
        ("https://receiver.example/hook", ("receiver.example:443",), False),
        ("https://receiver.example/hook", ("https://receiver.example:0/",), False),
        ("https://receiver.example/hook", ("https://receiver.example:invalid/",), False),
        ("https://receiver.example/hook", ("https://receiver.example/other",), False),
        ("https://receiver.example/hook", ("https://receiver.example/?query=1",), False),
        ("https://receiver.example/hook", ("https://receiver.example/#fragment",), False),
        ("https://receiver.example/hook", ("https://user@receiver.example/",), False),
        ("https://receiver.example/hook", ("https://\ud800.example/",), False),
        ("https://receiver.example/hook", ("receiver.example ",), False),
        ("https://receiver.example/hook", ("\ud800",), False),
        ("", (), False),
        (" https://receiver.example/hook", (), False),
        ("https://receiver.example/hook\\other", (), False),
        ("https://receiver.example/hook#fragment", (), False),
        ("https://receiver.example:invalid/hook", (), False),
        ("ftp://receiver.example/hook", (), False),
        ("******receiver.example/hook", (), False),
        ("http://receiver.example/hook", ("receiver.example",), False),
    ],
)
def test_destination_allowlist_validation(
    url: str, configured_urls: tuple[str, ...], allowed: bool
) -> None:
    assert destination_allowed(url, configured_urls) is allowed


async def test_resolve_returns_socket_addresses(monkeypatch: pytest.MonkeyPatch) -> None:
    calls = []

    def getaddrinfo(
        host: str,
        port: int,
        *,
        family: int,
        type: int,
    ) -> list[tuple[int, int, int, str, tuple[str, int]]]:
        calls.append((host, port, family, type))
        return [(family, type, 6, "", ("1.1.1.1", port))]

    monkeypatch.setattr(transport.socket, "getaddrinfo", getaddrinfo)

    assert await transport.resolve("receiver.example", 8443) == ["1.1.1.1"]
    assert calls == [("receiver.example", 8443, socket.AF_UNSPEC, socket.SOCK_STREAM)]


@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1:9090/",
        "https://me:pwd@example.com/",
        "https://example.com/#x",
        "https://example.com:0/",
        "https://example.com:65536/",
        "https:///missing-host/",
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


async def test_empty_allowlist_accepts_public_https_urls(monkeypatch: pytest.MonkeyPatch) -> None:
    out = configured()
    url = "https://webhook.site:8443/00000000-0000-4000-8000-000000000001?source=test"
    calls = []

    async def resolve(host: str, port: int) -> list[str]:
        calls.append((host, port))
        return ["1.1.1.1"]

    async def send(self: object, request: httpx.Request) -> httpx.Response:
        assert request.url.host == "1.1.1.1"
        assert request.url.port == 8443
        assert request.url.path.endswith("000000000001")
        return httpx.Response(204, stream=httpx.ByteStream(b""))

    monkeypatch.setattr(transport, "resolve", resolve)
    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", send)
    await out.check(url)
    result = await out.send(url, uuid4(), b"{}", b"x" * 32, datetime.now(UTC))

    assert result.status == "delivered"
    assert calls == [("webhook.site", 8443), ("webhook.site", 8443)]


@pytest.mark.parametrize(("status_code", "status"), [(204, "delivered"), (503, "failed")])
async def test_response_size_limit_closes_response(
    monkeypatch: pytest.MonkeyPatch, status_code: int, status: str
) -> None:
    settings = configured().settings.model_copy(update={"webhook_response_limit": 1})
    out = Outbound(settings)
    url = "https://receiver.example/hook"

    async def resolve(host: str, port: int) -> list[str]:
        return ["1.1.1.1"]

    async def send(self: object, request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code, stream=httpx.ByteStream(b"too large"))

    monkeypatch.setattr(transport, "resolve", resolve)
    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", send)
    result = await out.send(url, uuid4(), b"{}", b"x" * 32, datetime.now(UTC))

    assert result.status == status
    assert result.failure == "response_too_large"
    assert result.code == status_code


@pytest.mark.parametrize("failure", [OSError("offline"), ValueError("invalid response")])
async def test_transport_errors_leave_delivery_unknown(
    monkeypatch: pytest.MonkeyPatch, failure: Exception
) -> None:
    out = configured()

    async def pin(self: Outbound, url: str) -> tuple[httpx.URL, str, str]:
        raise failure

    monkeypatch.setattr(Outbound, "pin", pin)
    result = await out.send(
        "https://receiver.example/hook", uuid4(), b"{}", b"x" * 32, datetime.now(UTC)
    )

    assert result.status == "unknown"
    assert result.failure == "transport_error"
    assert result.code is None


async def test_hostname_allowlist_accepts_paths_on_exact_host(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    out = configured("webhook.site")
    calls = []

    async def resolve(host: str, port: int) -> list[str]:
        calls.append((host, port))
        return ["1.1.1.1"]

    monkeypatch.setattr(transport, "resolve", resolve)
    for url in (
        "https://webhook.site/00000000-0000-4000-8000-000000000001",
        "https://webhook.site:8443/another/path?source=test",
    ):
        target, host, authority = await out.pin(url)
        assert target.host == "1.1.1.1"
        assert host == "webhook.site"
        assert authority in ("webhook.site", "webhook.site:8443")

    assert calls == [("webhook.site", 443), ("webhook.site", 8443)]
    for url in (
        "https://sub.webhook.site/id",
        "https://webhook.site.example/id",
    ):
        with pytest.raises(Blocked):
            await out.pin(url)


@pytest.mark.parametrize(
    "url",
    [
        "http://example.com/hook",
        "https://localhost/hook",
        "https://127.0.0.1/hook",
        "https://10.0.0.1/hook",
        "https://192.168.1.1/hook",
        "https://169.254.169.254/latest/meta-data",
        "https://receiver.local/hook",
    ],
)
async def test_reject_unsafe_destinations_at_creation_and_delivery(url: str) -> None:
    out = configured()
    with pytest.raises(SluiceError) as rejected:
        await out.check(url)
    assert rejected.value.code == "destination_unavailable"

    result = await out.send(url, uuid4(), b"{}", b"x" * 32, datetime.now(UTC))
    assert result.failure == "destination_blocked"


@pytest.mark.parametrize(
    "address",
    [
        "127.0.0.1",
        "::1",
        "10.0.0.1",
        "192.168.1.1",
        "169.254.169.254",
        "fc00::1",
    ],
)
async def test_reject_private_dns_answers_at_creation_and_delivery(
    monkeypatch: pytest.MonkeyPatch, address: str
) -> None:
    out = configured()
    url = "https://receiver.example/hook"

    async def resolve(host: str, port: int) -> list[str]:
        assert host == "receiver.example" and port == 443
        return ["1.1.1.1", address]

    monkeypatch.setattr(transport, "resolve", resolve)
    with pytest.raises(SluiceError) as rejected:
        await out.check(url)
    assert rejected.value.code == "destination_unavailable"

    result = await out.send(url, uuid4(), b"{}", b"x" * 32, datetime.now(UTC))
    assert result.failure == "destination_blocked"


@pytest.mark.parametrize(
    "url",
    [
        "",
        " https://receiver.example/hook",
        "https://receiver.example/hook ",
        "https://receiver.example/hook#fragment",
        "https://receiver.example\\hook",
        "https://receiver.example/hook\n",
        "ftp://receiver.example/hook",
        "https:///hook",
        "https://receiver.example:0/hook",
        "******receiver.example/hook",
        "https://[invalid]/hook",
    ],
)
def test_destination_allowed_rejects_malformed_urls(url: str) -> None:
    assert not transport.destination_allowed(url, ())


@pytest.mark.parametrize(
    "entry",
    [
        "receiver.example/path",
        "receiver.example host",
        "http://receiver.example/",
        "https://user@receiver.example/",
        "https://receiver.example/path",
        "https://receiver.example/?query=1",
        "https://receiver.example/#fragment",
        "https://receiver.example:0/",
        "https://[invalid]/",
    ],
)
def test_allowlist_requires_hostname_or_origin(entry: str) -> None:
    assert not transport.destination_allowed("https://receiver.example/hook", (entry,))


def test_destination_allowlist_matches_exact_hosts_and_urls() -> None:
    assert transport.destination_allowed("https://receiver.example/hook", ("RECEIVER.EXAMPLE.",))
    assert transport.destination_allowed(
        "https://receiver.example/hook", ("https://receiver.example/",)
    )
    assert transport.destination_allowed(
        "https://receiver.example/hook", ("https://receiver.example/hook",)
    )
    assert not transport.destination_allowed(
        "https://sub.receiver.example/hook", ("receiver.example",)
    )
    assert not transport.destination_allowed("http://receiver.example/hook", ("receiver.example",))


async def test_dns_failures_map_to_safe_outcomes(monkeypatch: pytest.MonkeyPatch) -> None:
    out = configured()
    url = "https://receiver.example/hook"

    async def failed_resolve(host: str, port: int) -> list[str]:
        raise OSError("synthetic DNS failure")

    monkeypatch.setattr(transport, "resolve", failed_resolve)
    with pytest.raises(SluiceError) as rejected:
        await out.check(url)
    assert rejected.value.code == "destination_unavailable"
    result = await out.send(url, uuid4(), b"{}", b"x" * 32, datetime.now(UTC))
    assert result.status == "unknown" and result.failure == "transport_error"

    async def malformed_resolve(host: str, port: int) -> list[str]:
        return ["not-an-ip"]

    monkeypatch.setattr(transport, "resolve", malformed_resolve)
    with pytest.raises(SluiceError) as rejected:
        await out.check(url)
    assert rejected.value.code == "destination_unavailable"
    result = await out.send(url, uuid4(), b"{}", b"x" * 32, datetime.now(UTC))
    assert result.status == "failed" and result.failure == "destination_blocked"


@pytest.mark.parametrize(
    ("environment", "url", "allowed"),
    [
        ("test", "http://127.0.0.1:9090/hook", True),
        ("production", "http://127.0.0.1:9090/hook", False),
        ("test", "http://127.0.0.1:80/hook", False),
        ("test", "http://127.0.0.2:9090/hook", False),
    ],
)
async def test_http_destination_is_test_loopback_only(
    environment: str, url: str, allowed: bool
) -> None:
    out = Outbound(
        Settings(
            environment=environment,
            webhook_destinations=(url,),
            webhook_encryption_key=SecretStr(Fernet.generate_key().decode()),
        )
    )
    if allowed:
        target, host, authority = await out.pin(url)
        assert target.host == host == "127.0.0.1" and authority == "127.0.0.1:9090"
    else:
        with pytest.raises(Blocked):
            await out.pin(url)
