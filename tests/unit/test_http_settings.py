from pathlib import Path

import pytest
from pydantic import ValidationError

from sluice.core.config import Settings

pytestmark = pytest.mark.unit


def test_cors_origins_accept_json_array(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(
        "SLUICE_CORS_ALLOWED_ORIGINS",
        '["http://localhost:3000","http://127.0.0.1:3000"]',
    )
    settings = Settings()
    assert settings.cors_allowed_origins == (
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    )


def test_cors_origins_accept_explicit_comma_list(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(
        "SLUICE_CORS_ALLOWED_ORIGINS",
        "https://first.example, https://second.example",
    )
    settings = Settings(environment="production")
    assert settings.cors_allowed_origins == (
        "https://first.example",
        "https://second.example",
    )


@pytest.mark.parametrize(
    "origin",
    [
        "*",
        "dashboard.example",
        "https://dashboard.example/path",
        "https://user@dashboard.example",
        "https://@dashboard.example",
        "https://dashboard.example/",
        "https://dashboard.example?",
        "https://dashboard.example#anchor",
        "https://:443",
        "https://example:",
        "https://example:0",
        "https://example:65536",
        "https://example:abc",
        "https://*.example",
        "https://[::1]extra",
        "https://127.1",
        "https://bad..example",
        "https://bad name.example",
        " https://dashboard.example",
        "https://dashboard.example\t",
        "ftp://dashboard.example",
    ],
)
def test_cors_rejects_invalid_origins(origin: str) -> None:
    with pytest.raises(ValidationError):
        Settings(cors_allowed_origins=(origin,))


def test_environment_defaults_and_explicit_empty(monkeypatch: pytest.MonkeyPatch) -> None:
    assert Settings().cors_allowed_origins == ("http://localhost:3000", "http://127.0.0.1:3000")
    assert Settings(environment="test").cors_allowed_origins == ()
    assert Settings(environment="production").cors_allowed_origins == ()
    assert Settings(cors_allowed_origins=()).cors_allowed_origins == ()
    for empty in ("", "[]"):
        monkeypatch.setenv("SLUICE_CORS_ALLOWED_ORIGINS", empty)
        assert Settings().cors_allowed_origins == ()


def test_origin_serialization(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(
        "SLUICE_CORS_ALLOWED_ORIGINS",
        '["HTTPS://Dashboard.Example:443","http://127.0.0.1:80","https://[0:0::1]:08443","https://[::ffff:192.0.2.1]"]',
    )
    assert Settings(environment="test").cors_allowed_origins == (
        "https://dashboard.example",
        "http://127.0.0.1",
        "https://[::1]:8443",
        "https://[::ffff:c000:201]",
    )


@pytest.mark.parametrize("value", ['["https://example",]', "[1]", "https://example,", " "])
def test_bad_origin_lists_fail_closed(monkeypatch: pytest.MonkeyPatch, value: str) -> None:
    monkeypatch.setenv("SLUICE_CORS_ALLOWED_ORIGINS", value)
    with pytest.raises(ValidationError):
        Settings()


@pytest.mark.parametrize("host", ["localhost", "127.0.0.1", "[::1]"])
def test_production_rejects_http_loopback(host: str) -> None:
    with pytest.raises(ValidationError, match="HTTPS"):
        Settings(environment="production", cors_allowed_origins=(f"http://{host}:3000",))


def test_origins_reject_non_list_configuration() -> None:
    with pytest.raises(ValidationError):
        Settings.model_validate({"cors_allowed_origins": {"host": "https://dashboard.example"}})


def test_explicit_origins_from_dotenv(tmp_path: Path) -> None:
    source = tmp_path / "settings.env"
    source.write_text(
        "SLUICE_CORS_ALLOWED_ORIGINS=http://localhost:3000\n"
        "SLUICE_CLERK_ISSUER=https://clerk.example\n"
        "SLUICE_CLERK_PROVIDER_NAMESPACE=dashboard\n"
        "SLUICE_CLERK_AUTHORIZED_PARTIES=http://localhost:3000\n",
        encoding="utf-8",
    )
    settings = Settings(_env_file=source)
    assert (
        settings.cors_allowed_origins
        == settings.clerk_authorized_parties
        == ("http://localhost:3000",)
    )
