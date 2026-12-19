import json
import re
from importlib.metadata import version
from pathlib import Path
from typing import Annotated, Literal, Self
from urllib.parse import urlsplit

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError


class Settings(BaseSettings):
    """Validated configuration for one application instance."""

    model_config = SettingsConfigDict(
        env_prefix="SLUICE_",
        env_file_encoding="utf-8",
        dotenv_filtering="match_prefix",
        validate_by_name=True,
        frozen=True,
        str_strip_whitespace=True,
        hide_input_in_errors=True,
    )

    app_name: str = Field(default="Sluice", min_length=1)
    environment: Literal["development", "test", "production"] = "development"
    debug: bool = False
    app_version: str = Field(default_factory=lambda: version("sluice"), min_length=1)
    api_prefix: str = Field(default="/v1", pattern=r"^/v[1-9][0-9]*$")
    docs_enabled: bool = True
    cors_allowed_origins: Annotated[tuple[str, ...], NoDecode] = Field(
        default=("http://localhost:3000", "http://127.0.0.1:3000"),
        validation_alias="SLUICE_CORS_ALLOWED_ORIGINS",
    )

    database_url: SecretStr = Field(validation_alias="DATABASE_URL", repr=False)
    database_pool_size: int = Field(5, ge=1, le=100, validation_alias="DATABASE_POOL_SIZE")
    database_max_overflow: int = Field(5, ge=0, le=100, validation_alias="DATABASE_MAX_OVERFLOW")
    database_pool_timeout: float = Field(10, gt=0, le=300, validation_alias="DATABASE_POOL_TIMEOUT")
    database_pool_recycle: int = Field(
        1800, gt=0, le=86400, validation_alias="DATABASE_POOL_RECYCLE"
    )
    database_pool_pre_ping: bool = Field(True, validation_alias="DATABASE_POOL_PRE_PING")
    database_connect_timeout: float = Field(
        5, gt=0, le=300, validation_alias="DATABASE_CONNECT_TIMEOUT"
    )
    database_command_timeout: float = Field(
        15, gt=0, le=300, validation_alias="DATABASE_COMMAND_TIMEOUT"
    )
    database_readiness_timeout: float = Field(
        3, gt=0, le=30, validation_alias="DATABASE_READINESS_TIMEOUT"
    )
    database_ssl_mode: Literal["disable", "verify-full"] = Field(
        "verify-full", validation_alias="DATABASE_SSL_MODE"
    )
    database_ssl_ca_file: Path | None = Field(None, validation_alias="DATABASE_SSL_CA_FILE")

    @model_validator(mode="before")
    @classmethod
    def protect_database_url(cls, data: object) -> object:
        # Model-level errors retain the original input mapping in errors() and json().
        if isinstance(data, dict):
            for key in ("DATABASE_URL", "database_url"):
                value = data.get(key)
                if isinstance(value, str):
                    data[key] = SecretStr(value)
        return data

    @model_validator(mode="after")
    def validate_debug(self) -> Self:
        if self.environment == "production" and self.debug:
            raise ValueError("Debug mode is forbidden in production")
        return self

    @field_validator("cors_allowed_origins", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: object) -> object:
        if isinstance(value, str):
            if value.startswith("["):
                parsed = json.loads(value)
                if isinstance(parsed, list) and all(isinstance(item, str) for item in parsed):
                    return tuple(parsed)
            return tuple(part.strip() for part in value.split(",") if part.strip())
        return value

    @model_validator(mode="after")
    def validate_cors_origins(self) -> Self:
        for origin in self.cors_allowed_origins:
            parsed = urlsplit(origin)
            if (
                parsed.scheme not in {"http", "https"}
                or not parsed.netloc
                or parsed.path not in {"", "/"}
                or parsed.query
                or parsed.fragment
                or parsed.username
                or parsed.password
                or "*" in origin
            ):
                raise ValueError("CORS allowed origins must be explicit HTTP(S) origins")
            if self.environment == "production" and parsed.scheme == "http":
                if parsed.hostname not in {"localhost", "127.0.0.1"}:
                    raise ValueError("Production CORS origins must use HTTPS")
        return self

    @model_validator(mode="after")
    def validate_database(self) -> Self:
        raw = self.database_url.get_secret_value()
        try:
            url = make_url(raw)
        except ArgumentError, ValueError, TypeError:
            raise ValueError("Invalid DATABASE_URL") from None
        if (
            url.drivername != "postgresql+asyncpg"
            or not url.username
            or not url.password
            or not url.host
            or not url.database
            or (url.port is not None and not 1 <= url.port <= 65535)
            or re.search(r"[\s?#]|%(?![0-9a-fA-F]{2})", raw)
            or "@" in url.host
            or "/" in url.database
        ):
            raise ValueError(
                "DATABASE_URL requires postgresql+asyncpg, encoded credentials, "
                "a host and database, without query parameters or fragments"
            )
        if self.database_ssl_mode == "disable":
            if self.environment == "production" or url.host not in {
                "127.0.0.1",
                "::1",
                "localhost",
            }:
                raise ValueError("Disabling database TLS requires non-production loopback")
            if self.database_ssl_ca_file is not None:
                raise ValueError("DATABASE_SSL_CA_FILE requires verify-full")
        return self
