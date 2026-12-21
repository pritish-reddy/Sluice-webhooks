"""Resolve every approved URL once per send and connect only to that IP."""

import asyncio
import ipaddress
import math
import re
import socket
import ssl
from collections import deque
from dataclasses import dataclass
from datetime import datetime
from time import monotonic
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
    return address.is_global and not (
        address.is_multicast
        or address.is_reserved
        or address.is_loopback
        or address.is_link_local
        or address.is_unspecified
    )


async def resolve(host: str, port: int) -> list[str]:
    records = await asyncio.get_running_loop().getaddrinfo(host, port, type=socket.SOCK_STREAM)
    return [str(record[4][0]) for record in records]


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
        if (
            not self.cipher
            or url not in self.settings.webhook_destinations
            or not re.fullmatch(r"https?://[a-zA-Z0-9.\[\]:-]+(?:/[a-zA-Z0-9._~/-]*)?", url)
        ):
            raise Blocked
        try:
            target = httpx.URL(url)
        except httpx.InvalidURL:
            raise Blocked from None
        host = target.host
        if not host or ".." in target.path.split("/") or str(target) != url:
            raise Blocked
        if (
            self.settings.environment == "test"
            and host == "127.0.0.1"
            and target.scheme == "http"
            and target.port
            and target.port >= 1024
        ):
            return target, host, target.netloc.decode()
        if target.scheme != "https" or target.port not in (None, 443):
            raise Blocked
        ips = await resolve(host, 443)
        if not ips or not all(public(ip) for ip in ips):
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
                # A single raw transport has no cookie jar, proxy, redirect or retry policy.
                request = httpx.Request(
                    "POST", target, headers=headers, content=body, extensions={"sni_hostname": host}
                )
                async with httpx.AsyncHTTPTransport(
                    verify=self.tls, trust_env=False, retries=0
                ) as transport:
                    response = await transport.handle_async_request(request)
                    code = response.status_code
                    try:
                        size = 0
                        async for chunk in response.aiter_raw():
                            size += len(chunk)
                            if size > self.settings.webhook_response_limit:
                                return Outcome(
                                    "delivered" if 200 <= code < 300 else "failed",
                                    code,
                                    "response_too_large",
                                )
                    finally:
                        await response.aclose()
                    return (
                        Outcome("delivered", code)
                        if 200 <= code < 300
                        else Outcome("failed", code, "http_error")
                    )
        except Blocked:
            return Outcome("failed", failure="destination_blocked")
        except TimeoutError, httpx.TimeoutException:
            return Outcome("unknown", code, "timeout")
        except OSError, httpx.HTTPError, ValueError:
            return Outcome("unknown", code, "transport_error")
