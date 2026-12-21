from pathlib import Path

import pytest
from pydantic import SecretStr, ValidationError

from sluice.app import create_app
from sluice.core.config import Settings
from sluice.db.engine import Database
from sluice.main import build_app

pytestmark = pytest.mark.unit


@pytest.mark.usefixtures("clerk_configuration", "production_keys")
@pytest.mark.parametrize("name", ["SLUICE_CURSOR_SIGNING_KEY", "SLUICE_WEBHOOK_ENCRYPTION_KEY"])
def test_production_requires_stable_keys(monkeypatch: pytest.MonkeyPatch, name: str) -> None:
    monkeypatch.delenv(name)
    with pytest.raises(ValueError, match=name):
        create_app(Settings(environment="production"))


@pytest.mark.usefixtures("clerk_configuration", "production_keys")
def test_production_entrypoint(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("SLUICE_ENVIRONMENT", "production")
    apex = "https://sluice.site"
    monkeypatch.setenv("SLUICE_CLERK_AUTHORIZED_PARTIES", apex)
    for origin in ("", "https://preview.vercel.app", apex + ",https://www.sluice.site"):
        monkeypatch.setenv("SLUICE_CORS_ALLOWED_ORIGINS", origin)
        with pytest.raises(ValueError, match="exclusively"):
            build_app()
    monkeypatch.setenv("SLUICE_CORS_ALLOWED_ORIGINS", apex)
    assert build_app().openapi_url is None
    monkeypatch.setenv("SLUICE_CLERK_AUTHORIZED_PARTIES", "https://preview.vercel.app")
    with pytest.raises(ValueError, match="exclusively"):
        build_app()
    monkeypatch.setenv("SLUICE_CLERK_AUTHORIZED_PARTIES", apex)
    monkeypatch.setenv("SLUICE_CLERK_PROVIDER_NAMESPACE", "clerk_dev")
    with pytest.raises(ValueError, match="namespace"):
        build_app()
    monkeypatch.setenv("SLUICE_CLERK_ISSUER", "https://example.clerk.accounts.dev")
    with pytest.raises(ValueError, match="issuer"):
        build_app()


def test_managed_database_guards(monkeypatch: pytest.MonkeyPatch) -> None:
    with pytest.raises(ValidationError, match="session pooling"):
        Settings(
            environment="production",
            database_url=SecretStr("postgresql+asyncpg://user:fixture@db.example:6543/postgres"),
        )
    monkeypatch.setenv("DATABASE_SSL_CA_PEM", "invalid-ca-marker")
    with pytest.raises(ValidationError, match="one database CA") as exc:
        Settings(database_ssl_ca_file=Path("unused"))
    assert "invalid-ca-marker" not in exc.value.json()
    with pytest.raises(ValueError, match="CA certificates"):
        Database(Settings())
