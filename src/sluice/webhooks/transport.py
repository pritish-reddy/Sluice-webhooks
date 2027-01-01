"""Validate public destinations and pin sends to the resolved IP."""

import asyncio
import ipaddress
import math
import socket
import ssl
from collections import deque
from dataclasses import dataclass
from datetime import datetime
from time import monotonic
from urllib.parse import urlsplit
from uuid import UUID

import httpx
from cryptography.fernet import Fernet
from standardwebhooks.webhooks import Webhook

from sluice.core.config import Settings
from sluice.core.errors import SluiceError
from sluice.core.requests import error


class Blocked(Exception):
    pass


@dataclass(frozen=True)
class Outcome:
    status: str
    code: int | None = None
    failure: str | None = None
    retry_after: str | None = None


def public(ip: str) -> bool:
    address = ipaddress.ip_address(ip)
    if isinstance(address, ipaddress.IPv6Address) and (
        address.ipv4_mapped
        or address.sixtofour
        or address.teredo
        or address.is_site_local
        or address in ipaddress.ip_network("64:ff9b::/96")
    ):
        return False
    return address.is_global and not any(
        (
            address.is_private,
            address.is_loopback,
            address.is_link_local,
            address.is_reserved,
            address.is_multicast,
            address.is_unspecified,
        )
    )


async def resolve(host: str, port: int) -> list[str]:
    records = await asyncio.to_thread(
        socket.getaddrinfo,
        host,
        port,
        family=socket.AF_UNSPEC,
        type=socket.SOCK_STREAM,
    )
    return [str(record[4][0]) for record in records]


def normalized_host(host: str) -> str:
    host = host.rstrip(".").lower()
    try:
        return ipaddress.ip_address(host).compressed
    except ValueError:
        return host.encode("idna").decode("ascii")


def configured_host(value: str) -> str | None:
    try:
        if "://" not in value:
            if any(char in value for char in "/?#@:") or any(ord(char) <= 32 for char in value):
                return None
            return normalized_host(value)
        parsed = urlsplit(value)
        if parsed.port == 0:
            return None
    except ValueError, UnicodeError:
        return None
    if (
        parsed.scheme.lower() != "https"
        or not parsed.hostname
        or parsed.username is not None
        or parsed.password is not None
        or parsed.path not in ("", "/")
        or parsed.query
        or parsed.fragment
    ):
        return None
    try:
        return normalized_host(parsed.hostname)
    except UnicodeError:
        return None


def destination_allowed(url: str, configured: tuple[str, ...]) -> bool:
    if (
        not url
        or url != url.strip()
        or "\\" in url
        or "#" in url
        or any(ord(char) <= 32 for char in url)
    ):
        return False
    try:
        parsed = urlsplit(url)
        port = parsed.port
        target = httpx.URL(url)
    except ValueError, httpx.InvalidURL:
        return False
    if (
        parsed.scheme.lower() not in ("https", "http")
        or not parsed.hostname
        or not target.host
        or port == 0
        or parsed.username is not None
        or parsed.password is not None
    ):
        return False
    if url in configured:
        return True
    if parsed.scheme.lower() != "https":
        return False
    if not configured:
        return True
    try:
        hostname = normalized_host(parsed.hostname)
    except UnicodeError:
        return False
    return any(configured_host(value) == hostname for value in configured)


class Outbound:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._admissions: deque[float] = deque()
        self.slots = asyncio.Semaphore(settings.webhook_concurrency)
        key = settings.webhook_encryption_key
        self.cipher = Fernet(key.get_secret_value()) if key else None
        self.tls = ssl.create_default_context()

    def admit(self) -> None:
        """One rolling budget for the demo. No await or attacker-controlled buckets."""
        now = monotonic()
        while self._admissions and self._admissions[0] <= now - 60:
            self._admissions.popleft()
        if len(self._admissions) >= self.settings.webhook_requests_per_minute:
            raise SluiceError(
                status=429,
                code="delivery_rate_limited",
                title="Too Many Requests",
                detail="The shared delivery request limit has been reached.",
                headers={"Retry-After": str(max(1, math.ceil(self._admissions[0] + 60 - now)))},
            )
        self._admissions.append(now)

    def encryption(self) -> Fernet:
        if not self.cipher:
            raise error(503, "webhook_encryption_unavailable")
        return self.cipher

    async def pin(self, url: str) -> tuple[httpx.URL, str, str]:
        if not self.cipher or not destination_allowed(url, self.settings.webhook_destinations):
            raise Blocked
        try:
            parsed = urlsplit(url)
            target = httpx.URL(url)
        except ValueError, httpx.InvalidURL:
            raise Blocked from None
        host = target.host
        if not host:
            raise Blocked
        normalized_host = host.rstrip(".").lower()
        if parsed.scheme.lower() == "http":
            if (
                self.settings.environment == "test"
                and normalized_host == "127.0.0.1"
                and parsed.port
                and parsed.port >= 1024
                and url in self.settings.webhook_destinations
            ):
                return target, host, target.netloc.decode()
            raise Blocked
        if parsed.scheme.lower() != "https":
            raise Blocked
        if (
            normalized_host == "localhost"
            or normalized_host.endswith((".localhost", ".local"))
            or normalized_host == "local"
            or "%" in normalized_host
        ):
            raise Blocked
        try:
            address = ipaddress.ip_address(normalized_host)
        except ValueError:
            if ":" in normalized_host:
                raise Blocked from None
        else:
            if not public(str(address)):
                raise Blocked
        ips = await resolve(host, parsed.port or 443)
        try:
            safe = bool(ips) and all(public(ip) for ip in ips)
        except ValueError:
            safe = False
        if not safe:
            raise Blocked
        return target.copy_with(host=ips[0]), host, target.netloc.decode()

    async def check(self, url: str) -> None:
        self.encryption()
        try:
            async with asyncio.timeout(self.settings.webhook_timeout), self.slots:
                await self.pin(url)
        except Blocked, OSError, ValueError, TimeoutError:
            raise error(422, "destination_unavailable") from None

    async def send(
        self, url: str, delivery: UUID, body: bytes, key: bytes, stamp: datetime
    ) -> Outcome:
        code = None
        try:
            async with asyncio.timeout(self.settings.webhook_timeout):
                target, host, authority = await self.pin(url)
                headers = {
                    "Host": authority,
                    "Content-Type": "application/json",
                    "Accept-Encoding": "identity",
                    "webhook-id": str(delivery),
                    "webhook-timestamp": str(int(stamp.timestamp())),
                    "webhook-signature": Webhook(key).sign(str(delivery), stamp, body),
                }
                request = httpx.Request(
                    "POST", target, headers=headers, content=body, extensions={"sni_hostname": host}
                )
                async with httpx.AsyncClient(
                    transport=httpx.AsyncHTTPTransport(verify=self.tls, trust_env=False, retries=0),
                    trust_env=False,
                    follow_redirects=False,
                ) as client:
                    response = await client.send(request, stream=True)
                    code = response.status_code
                    raw_retry_after = response.headers.get("retry-after")
                    retry_after = (
                        raw_retry_after[:128]
                        if raw_retry_after and len(raw_retry_after) <= 128
                        else None
                    )
                    try:
                        size = 0
                        async for chunk in response.aiter_raw():
                            size += len(chunk)
                            if size > self.settings.webhook_response_limit:
                                return Outcome(
                                    "delivered" if 200 <= code < 300 else "failed",
                                    code,
                                    "response_too_large",
                                    retry_after if not (200 <= code < 300) else None,
                                )
                    finally:
                        await response.aclose()
                    return (
                        Outcome("delivered", code)
                        if 200 <= code < 300
                        else Outcome("failed", code, "http_error", retry_after)
                    )
        except Blocked:
            return Outcome("failed", failure="destination_blocked")
        except TimeoutError, httpx.TimeoutException:
            return Outcome("unknown", code, "timeout")
        except OSError, httpx.HTTPError, ValueError:
            return Outcome("unknown", code, "transport_error")
