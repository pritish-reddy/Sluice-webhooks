import ssl
from pathlib import Path
from unittest.mock import patch

import pytest
from pydantic import SecretStr, ValidationError
from sqlalchemy.ext.asyncio import create_async_engine

from sluice.core.config import Settings
from sluice.db.engine import Database

pytestmark = pytest.mark.unit


def test_missing_database_url(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DATABASE_URL")
    with pytest.raises(ValidationError, match="DATABASE_URL"):
        Settings()


def test_database_defaults_and_environment_precedence(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    settings = Settings()
    assert settings.database_pool_size == settings.database_max_overflow == 5
    assert settings.database_pool_timeout == 10
    assert settings.database_pool_recycle == 1800
    assert settings.database_pool_pre_ping
    assert settings.database_connect_timeout == 5
    assert settings.database_command_timeout == 15
    assert settings.database_readiness_timeout == 3
    assert settings.database_ssl_mode == "verify-full"

    dotenv = tmp_path / ".env"
    dotenv.write_text("DATABASE_POOL_SIZE=4\nDATABASE_MAX_OVERFLOW=0\n")
    monkeypatch.setenv("DATABASE_POOL_SIZE", "2")
    settings = Settings(_env_file=dotenv)
    assert settings.database_pool_size == 2
    assert settings.database_max_overflow == 0
    assert Settings(_env_file=dotenv, database_pool_size=1).database_pool_size == 1


@pytest.mark.parametrize(
    "url",
    [
        "malformed-input",
        "sqlite:///test",
        "postgresql://user:marker@db/test",
        "postgresql+psycopg://user:marker@db/test",
        "postgresql+asyncpg://db/test",
        "postgresql+asyncpg://user:marker@/test",
        "postgresql+asyncpg://user:marker@db:bad/test",
        "postgresql+asyncpg://user:marker@db:65536/test",
        "postgresql+asyncpg://user:marker@db/",
        "postgresql+asyncpg://user:marker@db/test?sslmode=disable",
        "postgresql+asyncpg://user:marker@db/test?ssl=false",
        "postgresql+asyncpg://user:marker@db/test?host=elsewhere",
        "postgresql+asyncpg://user:marker%ZZ@db/test",
    ],
)
def test_invalid_database_url_is_redacted(monkeypatch: pytest.MonkeyPatch, url: str) -> None:
    monkeypatch.setenv("DATABASE_URL", url)
    with pytest.raises(ValidationError, match="DATABASE_URL") as error:
        Settings()
    for rendered in (str(error.value), repr(error.value.errors()), error.value.json()):
        assert "marker" not in rendered
        assert url not in rendered


@pytest.mark.parametrize(
    ("name", "value"),
    [
        ("POOL_SIZE", "0"),
        ("POOL_SIZE", "101"),
        ("MAX_OVERFLOW", "-1"),
        ("MAX_OVERFLOW", "101"),
        ("POOL_RECYCLE", "0"),
        ("POOL_TIMEOUT", "-1"),
        ("CONNECT_TIMEOUT", "inf"),
        ("COMMAND_TIMEOUT", "nan"),
        ("READINESS_TIMEOUT", "0"),
        ("READINESS_TIMEOUT", "31"),
        ("SSL_MODE", "prefer"),
    ],
)
def test_invalid_limits(monkeypatch: pytest.MonkeyPatch, name: str, value: str) -> None:
    monkeypatch.setenv(f"DATABASE_{name}", value)
    with pytest.raises(ValidationError, match=name):
        Settings()


def test_tls_cannot_be_downgraded() -> None:
    with pytest.raises(ValidationError, match="loopback"):
        Settings(environment="production", database_ssl_mode="disable")
    with pytest.raises(ValidationError, match="loopback"):
        Settings(
            database_url=SecretStr("postgresql+asyncpg://example:synthetic@db.example/test"),
            database_ssl_mode="disable",
        )
    with pytest.raises(ValidationError, match="CA_FILE"):
        Settings(database_ssl_mode="disable", database_ssl_ca_file=Path("unused.pem"))


def test_invalid_ca_fails_before_serving(tmp_path: Path) -> None:
    ca = tmp_path / "ca.pem"
    ca.write_text("not a certificate")
    with pytest.raises(ValueError, match="CA certificates"):
        Database(Settings(database_ssl_ca_file=ca))


async def test_encoded_credentials_and_driver_tls() -> None:
    settings = Settings(
        environment="production",
        database_url=SecretStr("postgresql+asyncpg://demo%40name:marker%2F%40%25@db.example/test"),
    )
    assert "marker" not in repr(settings) + settings.model_dump_json()
    with patch("sluice.db.engine.create_async_engine", wraps=create_async_engine) as create:
        database = Database(settings)
    try:
        assert database.engine.url.username == "demo@name"
        assert database.engine.url.password == "marker/@%"
        assert "marker" not in repr(database.engine.url)
        kwargs = create.call_args.kwargs
        assert kwargs["hide_parameters"] and not kwargs["echo"]
        args = kwargs["connect_args"]
        assert args["timeout"] == 5
        assert args["command_timeout"] == 15
        assert args["ssl"].verify_mode == ssl.CERT_REQUIRED
        assert args["ssl"].check_hostname
    finally:
        await database.engine.dispose()
