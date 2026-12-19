from importlib.metadata import version
from pathlib import Path

import pytest
from pydantic import ValidationError

from sluice.app import create_app
from sluice.core.config import Settings
from sluice.main import build_app

pytestmark = pytest.mark.unit


def test_defaults() -> None:
    settings = Settings()
    assert settings.app_name == "Sluice"
    assert settings.app_version == version("sluice")
    assert settings.environment == "development"
    assert settings.debug is False
    assert settings.docs_enabled is True
    assert settings.api_prefix == "/v1"


def test_settings_precedence(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.chdir(tmp_path)
    (tmp_path / ".env").write_text(
        "SLUICE_APP_NAME=File name\nSLUICE_APP_VERSION=2.3.4\nOTHER_SETTING=ignored\n",
        encoding="utf-8",
    )
    monkeypatch.setenv("SLUICE_APP_NAME", "Environment name")
    monkeypatch.setenv("SLUICE_DEBUG", "true")
    monkeypatch.setenv("SLUICE_API_PREFIX", "/v2")

    server = build_app()
    assert server.title == "Environment name"
    assert server.version == "2.3.4"
    assert server.debug is True
    assert Settings().api_prefix == "/v2"

    injected = Settings(app_name="Injected name", debug=False)
    app = create_app(injected)
    assert app.title == "Injected name"
    assert app.debug is False
    assert app.version == version("sluice")


def test_only_server_reads_local_dotenv(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.chdir(tmp_path)
    (tmp_path / ".env").write_text("SLUICE_ENVIRONMENT=invalid\n", encoding="utf-8")

    assert create_app().title == "Sluice"
    with pytest.raises(ValidationError, match="environment"):
        build_app()


@pytest.mark.parametrize(
    ("name", "value"),
    [
        ("ENVIRONMENT", "staging"),
        ("APP_NAME", "   "),
        ("APP_VERSION", ""),
        ("DEBUG", "sometimes"),
        ("DOCS_ENABLED", "invalid"),
        ("API_PREFIX", "v1"),
        ("API_PREFIX", "/v1/"),
        ("API_PREFIX", "/v1/../health"),
    ],
)
def test_invalid_configuration_fails_at_creation(
    monkeypatch: pytest.MonkeyPatch, name: str, value: str
) -> None:
    monkeypatch.setenv(f"SLUICE_{name}", value)
    with pytest.raises(ValidationError, match=name.lower()):
        create_app()


def test_production_rejects_debug_without_echoing_inputs(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SLUICE_ENVIRONMENT", "production")
    monkeypatch.setenv("SLUICE_DEBUG", "true")
    monkeypatch.setenv("SLUICE_APP_NAME", "synthetic-marker")
    with pytest.raises(ValidationError, match="Debug mode is forbidden") as error:
        create_app()
    assert "synthetic-marker" not in str(error.value)
    assert "synthetic@" not in error.value.json()
    assert "postgresql+asyncpg://" not in repr(error.value.errors())
