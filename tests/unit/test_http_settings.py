import pytest
from pydantic import ValidationError

from sluice.core.config import Settings

pytestmark = pytest.mark.unit


def test_cors_origins_default_to_local_nextjs(monkeypatch: pytest.MonkeyPatch) -> None:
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
    ],
)
def test_cors_rejects_invalid_origins(origin: str) -> None:
    with pytest.raises(ValidationError):
        Settings(cors_allowed_origins=(origin,))
