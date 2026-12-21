import os

import pytest


@pytest.fixture(autouse=True)
def isolate_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    """Prevent developer and CI application settings from leaking into tests."""
    for name in list(os.environ):
        if name.upper().startswith(("SLUICE_", "DATABASE_", "TEST_DATABASE_")):
            monkeypatch.delenv(name)
    for name in (
        "PGHOST",
        "PGPORT",
        "PGUSER",
        "PGPASSWORD",
        "PGDATABASE",
        "PGSSLMODE",
        "PGPASSFILE",
    ):
        monkeypatch.delenv(name, raising=False)
    # A synthetic, unconnected target for factory tests. Integration replaces it explicitly.
    monkeypatch.setenv("DATABASE_URL", "postgresql+asyncpg://test:synthetic@127.0.0.1:1/unit")


@pytest.fixture
def clerk_configuration(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SLUICE_CLERK_ISSUER", "https://clerk.example")
    monkeypatch.setenv("SLUICE_CLERK_PROVIDER_NAMESPACE", "dashboard")
    monkeypatch.setenv("SLUICE_CLERK_AUTHORIZED_PARTIES", "https://dashboard.example")


@pytest.fixture
def production_keys(monkeypatch: pytest.MonkeyPatch) -> None:
    import secrets

    from cryptography.fernet import Fernet

    monkeypatch.setenv("SLUICE_CURSOR_SIGNING_KEY", secrets.token_urlsafe(32))
    monkeypatch.setenv("SLUICE_WEBHOOK_ENCRYPTION_KEY", Fernet.generate_key().decode())
