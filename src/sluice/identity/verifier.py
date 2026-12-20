"""Clerk dashboard sessions. A token can select only a key in the configured JWKS."""

import asyncio
import hashlib
import json
import re
import time
from dataclasses import dataclass

import httpx
import jwt
from cryptography.hazmat.primitives.asymmetric.rsa import RSAPublicKey

from sluice.core.config import Settings


class InvalidSession(Exception):
    pass


class VerificationUnavailable(Exception):
    pass


@dataclass(frozen=True, slots=True)
class Identity:
    provider: str
    subject: str


def _public_keys(document: bytes) -> dict[str, jwt.PyJWK]:
    data = json.loads(document)
    entries = data.get("keys") if isinstance(data, dict) else None
    if not isinstance(entries, list) or len(entries) > 32:
        raise ValueError("Invalid key set")
    keys = {}
    for entry in entries:
        if not isinstance(entry, dict) or entry.get("kty") != "RSA":
            continue
        if entry.get("alg", "RS256") != "RS256" or entry.get("use", "sig") != "sig":
            continue
        kid = entry.get("kid")
        if not isinstance(kid, str) or not kid or kid in keys or "d" in entry:
            raise ValueError("Invalid signing key")
        if any(not isinstance(entry.get(field), str) for field in ("n", "e")):
            raise ValueError("Invalid public key parameters")
        key = jwt.PyJWK.from_dict(entry, algorithm="RS256")
        if not isinstance(key.key, RSAPublicKey) or key.key.key_size < 2048:
            raise ValueError("Invalid RSA key")
        keys[kid] = key
    if not keys:
        raise ValueError("No usable keys")
    return keys


class ClerkVerifier:
    def __init__(
        self, settings: Settings, *, transport: httpx.AsyncBaseTransport | None = None
    ) -> None:
        if not settings.clerk_issuer or not settings.clerk_provider_namespace:
            raise ValueError("Missing Clerk configuration")
        self.settings = settings
        self.issuer = settings.clerk_issuer
        fingerprint = hashlib.sha256(self.issuer.encode()).hexdigest()[:32]
        self.provider = f"{settings.clerk_provider_namespace}:{fingerprint}"
        self._transport = transport
        self._lock = asyncio.Lock()
        self._keys: dict[str, jwt.PyJWK] = {}
        self._expires = 0.0
        self._refresh_after = 0.0
        self._failed = False

    async def _fetch(self) -> dict[str, jwt.PyJWK]:
        # A refresh owns a short-lived client. Loading the TLS trust store may block.
        async with asyncio.timeout(self.settings.clerk_jwks_timeout):
            client = await asyncio.to_thread(
                httpx.AsyncClient,
                transport=self._transport,
                trust_env=False,
                follow_redirects=False,
            )
            async with (
                client,
                client.stream("GET", f"{self.issuer}/.well-known/jwks.json") as response,
            ):
                response.raise_for_status()
                body = bytearray()
                async for chunk in response.aiter_bytes():
                    if len(body) + len(chunk) > 65536:
                        raise ValueError("Oversized key set")
                    body.extend(chunk)
            return await asyncio.to_thread(_public_keys, bytes(body))

    async def _key(self, kid: str) -> jwt.PyJWK:
        if time.monotonic() < self._expires and kid in self._keys:
            return self._keys[kid]
        async with self._lock:
            now = time.monotonic()
            if now >= self._refresh_after:
                try:
                    keys = await self._fetch()
                except (
                    httpx.HTTPError,
                    TimeoutError,
                    OSError,
                    jwt.PyJWTError,
                    ValueError,
                    TypeError,
                    OverflowError,
                    RecursionError,
                ):
                    self._failed = True
                else:
                    self._failed = False
                    self._keys = keys
                    self._expires = time.monotonic() + self.settings.clerk_jwks_ttl
                self._refresh_after = time.monotonic() + self.settings.clerk_jwks_refresh_interval
            if time.monotonic() < self._expires and kid in self._keys:
                return self._keys[kid]
            if self._failed or time.monotonic() >= self._expires:
                raise VerificationUnavailable
            raise InvalidSession

    async def verify(self, token: str) -> Identity:
        if len(token) > 16384 or not re.fullmatch(r"[\w-]+\.[\w-]+\.[\w-]+", token, re.ASCII):
            raise InvalidSession
        try:
            header = jwt.get_unverified_header(token)
            kid = header.get("kid")
            if (
                header.get("alg") != "RS256"
                or header.get("typ", "JWT") != "JWT"
                or not isinstance(kid, str)
                or not 1 <= len(kid) <= 256
            ):
                raise InvalidSession
            key = await self._key(kid)
            return await asyncio.to_thread(self._verify_claims, token, key)
        except jwt.PyJWTError, ValueError, TypeError, OverflowError, RecursionError:
            raise InvalidSession from None

    def _verify_claims(self, token: str, key: jwt.PyJWK) -> Identity:
        claims = jwt.decode(
            token,
            key,
            algorithms=["RS256"],
            issuer=self.issuer,
            audience=self.settings.clerk_audience,
            leeway=self.settings.clerk_clock_skew,
            options={
                "require": ["iss", "sub", "sid", "azp", "exp", "iat", "nbf", "v"],
                "verify_aud": self.settings.clerk_audience is not None,
            },
        )
        subject = claims["sub"]
        session = claims["sid"]
        if (
            not isinstance(subject, str)
            or not re.fullmatch(r"user_[A-Za-z0-9_-]+", subject)
            or len(subject) > 255
            or not isinstance(session, str)
            or not re.fullmatch(r"sess_[A-Za-z0-9_-]+", session)
            or type(claims["v"]) is not int
            or claims["v"] != 2
            or claims.get("sts", "active") != "active"
            or "act" in claims
            or claims.get("typ", "session_token") != "session_token"
            or claims["azp"] not in self.settings.clerk_authorized_parties
            or any(type(claims[name]) is not int for name in ("iat", "nbf", "exp"))
            or max(claims["iat"], claims["nbf"]) >= claims["exp"]
        ):
            raise InvalidSession
        return Identity(self.provider, subject)
