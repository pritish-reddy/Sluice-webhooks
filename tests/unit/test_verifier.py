import asyncio
import time
from typing import Any

import httpx
import jwt
import pytest
from pydantic import ValidationError
from tests.signing import SigningKey

from sluice.app import create_app
from sluice.core.config import Settings
from sluice.identity.verifier import ClerkVerifier, InvalidSession, VerificationUnavailable

pytestmark = pytest.mark.unit


@pytest.fixture(scope="module")
def signer() -> SigningKey:
    return SigningKey()


def test_clerk_configuration_fails_closed() -> None:
    with pytest.raises(ValueError, match="Clerk"):
        create_app(Settings(environment="production"))
    with pytest.raises(ValidationError):
        Settings(clerk_issuer="https://issuer.example")
    assert Settings().clerk_issuer is None


@pytest.mark.usefixtures("clerk_configuration")
@pytest.mark.parametrize(
    ("key", "value"),
    [
        ("ISSUER", "http://localhost"),
        ("ISSUER", "https://example/path"),
        ("PROVIDER_NAMESPACE", "with spaces"),
        ("AUTHORIZED_PARTIES", "*"),
        ("AUTHORIZED_PARTIES", ""),
        ("CLOCK_SKEW", "61"),
        ("JWKS_TIMEOUT", "0"),
        ("JWKS_TTL", "3601"),
        ("JWKS_REFRESH_INTERVAL", "0"),
    ],
)
def test_invalid_settings(monkeypatch: pytest.MonkeyPatch, key: str, value: str) -> None:
    monkeypatch.setenv(f"SLUICE_CLERK_{key}", value)
    with pytest.raises(ValidationError):
        Settings()


@pytest.mark.usefixtures("clerk_configuration")
@pytest.mark.parametrize(
    "changes",
    [
        {"iss": "https://other.example"},
        {"sub": None},
        {"sub": ""},
        {"sub": " "},
        {"sub": 1},
        {"sid": None},
        {"sid": "not-a-session"},
        {"sts": "pending"},
        {"sts": "ended"},
        {"act": {"sub": "user_impersonating"}},
        {"typ": "oauth_token"},
        {"v": 1},
        {"v": 2.0},
        {"azp": None},
        {"azp": "https://dashboard.example.evil.example"},
        {"exp": None},
        {"exp": 1},
        {"iat": None},
        {"nbf": None},
        {"nbf": 2**40},
        {"iat": 2**40},
        {"iat": "no"},
        {"iat": True},
        {"exp": []},
        {"aud": "other"},
        {"header": {"typ": "at+jwt"}},
        {"header": {"kid": ""}},
    ],
)
async def test_invalid_sessions(signer: SigningKey, changes: dict[str, Any]) -> None:
    verifier = signer.verifier(Settings(clerk_audience="dashboard"))
    with pytest.raises(InvalidSession):
        await verifier.verify(signer.token(**{"aud": "dashboard", **changes}))


@pytest.mark.usefixtures("clerk_configuration")
async def test_signature_algorithm_audience_and_namespace(signer: SigningKey) -> None:
    settings = Settings(clerk_audience="dashboard")
    verifier = signer.verifier(settings)
    for invalid in (
        "bad",
        "a.b.c",
        signer.token(),
        SigningKey().token(aud="dashboard"),
        jwt.encode(
            {}, "synthetic-test-value".ljust(40, "x"), algorithm="HS256", headers={"kid": "one"}
        ),
    ):
        with pytest.raises(InvalidSession):
            await verifier.verify(invalid)
    identity = await verifier.verify(signer.token(aud=["dashboard"], sts="active"))
    assert identity.subject == "user_one"
    other = signer.verifier(Settings(clerk_issuer="https://other.example"))
    second = await other.verify(signer.token(iss="https://other.example"))
    assert second.subject == identity.subject and second.provider != identity.provider
    assert len(second.provider) <= 50


@pytest.mark.usefixtures("clerk_configuration")
async def test_concurrent_refresh_rotation_and_outage(signer: SigningKey) -> None:
    rotated = SigningKey("two")
    calls = 0
    now = time.monotonic()

    async def fetch(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        if calls > 2:
            raise httpx.ReadTimeout("temporary failure")
        return httpx.Response(200, json={"keys": [signer.public if calls == 1 else rotated.public]})

    verifier = ClerkVerifier(Settings(), transport=httpx.MockTransport(fetch))
    token = signer.token()
    async with asyncio.timeout(5):
        ids = await asyncio.gather(*(verifier.verify(token) for _ in range(12)))
    assert len(set(ids)) == 1 and calls == 1
    # Advance the cache deadlines without sleeping or changing the event loop clock.
    verifier._refresh_after = now
    new = rotated.token()
    await verifier.verify(new)
    assert calls == 2
    for index in range(8):
        with pytest.raises(InvalidSession):
            await verifier.verify(signer.token(header={"kid": f"unknown-{index}"}))
    assert calls == 2
    verifier._refresh_after = now
    for _ in range(2):
        with pytest.raises(VerificationUnavailable):
            await verifier.verify(token)
    assert calls == 3
    await verifier.verify(new)
    verifier._expires = now
    with pytest.raises(VerificationUnavailable):
        await verifier.verify(new)
    assert calls == 3


@pytest.mark.usefixtures("clerk_configuration")
async def test_malformed_or_oversized_key_sets(signer: SigningKey) -> None:
    for keys in (
        None,
        [],
        [None],
        [dict(signer.public, use="enc")],
        [signer.public] * 2,
        [dict(signer.public, n=1)],
        [dict(signer.public, kid="x" * 65536)],
    ):

        def fetch(request: httpx.Request, entries: object = keys) -> httpx.Response:
            return httpx.Response(200, json={"keys": entries})

        verifier = ClerkVerifier(Settings(), transport=httpx.MockTransport(fetch))
        with pytest.raises(VerificationUnavailable):
            await verifier.verify(signer.token())


@pytest.mark.usefixtures("clerk_configuration")
def test_production_party_requires_https() -> None:
    with pytest.raises(ValidationError):
        Settings(environment="production", clerk_authorized_parties=("http://localhost:3000",))


def test_cursor_secret_is_masked_and_bounded(monkeypatch: pytest.MonkeyPatch) -> None:
    key = "synthetic-secret-value".ljust(40, "x")
    monkeypatch.setenv("SLUICE_CURSOR_SIGNING_KEY", key)
    settings = Settings()
    assert settings.cursor_signing_key.get_secret_value() == key
    assert key not in repr(settings) + settings.model_dump_json()
    monkeypatch.setenv("SLUICE_CURSOR_SIGNING_KEY", "redaction-marker")
    with pytest.raises(ValidationError) as exc:
        Settings()
    assert "redaction-marker" not in exc.value.json()
