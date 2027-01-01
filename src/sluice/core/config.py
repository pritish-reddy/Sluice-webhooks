import json
import re
import secrets
from importlib.metadata import version
from pathlib import Path
from typing import Annotated, Literal, Self

from pydantic import Field, HttpUrl, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError


def _default_origins(data: dict[str, object]) -> tuple[str, ...]:
    if data["environment"] == "development":
        return ("http://localhost:3000", "http://127.0.0.1:3000")
    return ()


def _browser_origin(value: object) -> str:
    """Accept only an HTTP(S) authority and serialize it for exact CORS matching."""
    if not isinstance(value, str):
        raise ValueError("Browser origins must be strings")
    match = re.fullmatch(
        r"https?://(\[[a-f0-9:.]+\]|[a-z0-9.-]+)(?::[0-9]+)?", value, re.ASCII | re.IGNORECASE
    )
    if match is None:
        raise ValueError("Expected an explicit HTTP(S) origin without a path")
    host = match[1].lower()
    origin = HttpUrl(value)
    if not host.startswith("["):
        # Reject invalid DNS labels and ambiguous IPv4 shorthand such as 127.1.
        if (
            origin.host != host
            or len(host) > 253
            or any(
                not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", label)
                for label in host.split(".")
            )
        ):
            raise ValueError("Invalid origin hostname")
    if origin.port == 0:
        raise ValueError("Invalid origin port")
    # HttpUrl serializes IPv6 and default ports like a browser, adding a root path.
    return str(origin).removesuffix("/")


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
        default_factory=_default_origins,
    )

    clerk_issuer: str | None = None
    clerk_provider_namespace: str | None = Field(default=None, pattern=r"^[a-z0-9_-]{1,17}$")
    clerk_authorized_parties: Annotated[tuple[str, ...], NoDecode] = ()
    clerk_audience: str | None = Field(default=None, min_length=1)
    clerk_clock_skew: int = Field(default=5, ge=0, le=60)
    clerk_jwks_timeout: float = Field(default=3, gt=0, le=10)
    clerk_jwks_ttl: int = Field(default=300, ge=30, le=3600)
    clerk_jwks_refresh_interval: int = Field(default=10, ge=1, le=30)

    cursor_signing_key: SecretStr = Field(
        default_factory=lambda: SecretStr(secrets.token_urlsafe(32)), min_length=32, repr=False
    )

    webhook_encryption_key: SecretStr | None = Field(default=None, repr=False)
    webhook_delivery_mode: Literal["direct", "worker"] = "direct"
    webhook_destinations: tuple[str, ...] = Field(default=(), max_length=100)
    webhook_max_endpoints: int = Field(default=10, ge=1, le=50)
    webhook_requests_per_minute: int = Field(default=30, ge=1, le=600)
    webhook_concurrency: int = Field(default=4, ge=1, le=32)
    webhook_timeout: float = Field(default=5, gt=0, le=15)
    webhook_body_limit: int = Field(default=65536, ge=1024, le=524288)
    webhook_response_limit: int = Field(default=8192, ge=1, le=65536)
    webhook_max_attempts: int = Field(default=6, ge=1, le=20)
    webhook_max_age_seconds: int = Field(default=86400, ge=60, le=604800)
    webhook_retry_base_seconds: float = Field(default=2.0, gt=0, le=300)
    webhook_retry_max_seconds: float = Field(default=3600.0, gt=0, le=86400)
    webhook_retry_unknown_outcomes: bool = False
    webhook_worker_batch_size: int = Field(default=10, ge=1, le=100)
    webhook_worker_concurrency: int = Field(default=4, ge=1, le=32)
    webhook_worker_poll_interval: float = Field(default=0.5, ge=0.05, le=30)
    webhook_worker_poll_max_interval: float = Field(default=5.0, ge=0.1, le=60)
    webhook_worker_lease_seconds: float = Field(default=30.0, ge=5, le=300)
    webhook_worker_recovery_interval: float = Field(default=5.0, ge=0.5, le=60)
    webhook_worker_shutdown_timeout: float = Field(default=20.0, ge=1, le=120)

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
    database_ssl_ca_pem: SecretStr | None = Field(
        None, validation_alias="DATABASE_SSL_CA_PEM", repr=False, min_length=1
    )

    @model_validator(mode="before")
    @classmethod
    def protect_secrets(cls, data: object) -> object:
        # Model-level errors retain the original input mapping in errors() and json().
        if isinstance(data, dict):
            for key in (
                "DATABASE_URL",
                "DATABASE_SSL_CA_PEM",
                "database_ssl_ca_pem",
                "database_url",
                "SLUICE_CURSOR_SIGNING_KEY",
                "cursor_signing_key",
                "webhook_encryption_key",
                "SLUICE_WEBHOOK_ENCRYPTION_KEY",
            ):
                value = data.get(key)
                if isinstance(value, str):
                    data[key] = SecretStr(value)
        return data

    @model_validator(mode="after")
    def validate_debug(self) -> Self:
        if self.environment == "production" and self.debug:
            raise ValueError("Debug mode is forbidden in production")
        return self

    @model_validator(mode="after")
    def validate_worker(self) -> Self:
        if self.webhook_worker_poll_max_interval < self.webhook_worker_poll_interval:
            raise ValueError(
                "webhook_worker_poll_max_interval must be >= webhook_worker_poll_interval"
            )
        if self.webhook_worker_lease_seconds < self.webhook_timeout + 5:
            raise ValueError("webhook_worker_lease_seconds must be >= webhook_timeout + 5")
        if self.webhook_retry_max_seconds < self.webhook_retry_base_seconds:
            raise ValueError("webhook_retry_max_seconds must be >= webhook_retry_base_seconds")
        return self

    @field_validator("cors_allowed_origins", "clerk_authorized_parties", mode="before")
    @classmethod
    def parse_origins(cls, value: object) -> tuple[str, ...]:
        if isinstance(value, str):
            if value == "":
                return ()
            if value.lstrip().startswith("["):
                value = json.loads(value)
            else:
                value = re.split(r" *, *", value)
        if not isinstance(value, (tuple, list)):
            raise ValueError("Expected an array or comma-separated list of origins")
        return tuple(_browser_origin(origin) for origin in value)

    @model_validator(mode="after")
    def validate_cors_origins(self) -> Self:
        if self.environment == "production" and any(
            not origin.startswith("https://") for origin in self.cors_allowed_origins
        ):
            raise ValueError("Production CORS origins must use HTTPS")
        return self

    @field_validator("webhook_encryption_key")
    @classmethod
    def validate_encryption_key(cls, key: SecretStr | None) -> SecretStr | None:
        if key is not None:
            from cryptography.fernet import Fernet

            Fernet(key.get_secret_value())
        return key

    @field_validator("clerk_issuer", mode="before")
    @classmethod
    def validate_issuer(cls, value: object) -> object:
        if value is None:
            return None
        issuer = _browser_origin(value)
        if not issuer.startswith("https://") or issuer != value:
            raise ValueError("Clerk issuer must be a canonical HTTPS origin")
        return issuer

    @model_validator(mode="after")
    def validate_clerk(self) -> Self:
        if (
            self.clerk_issuer
            or self.clerk_provider_namespace
            or self.clerk_authorized_parties
            or self.clerk_audience
        ):
            if not (
                self.clerk_issuer
                and self.clerk_provider_namespace
                and self.clerk_authorized_parties
            ):
                raise ValueError(
                    "Configure Clerk issuer, provider namespace and authorized parties together"
                )
        if self.environment == "production" and any(
            not origin.startswith("https://") for origin in self.clerk_authorized_parties
        ):
            raise ValueError("Production Clerk authorized parties must use HTTPS")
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
        if self.environment == "production" and url.port == 6543:
            raise ValueError("Use direct PostgreSQL or session pooling, not transaction pooling")
        if self.database_ssl_ca_pem is not None and self.database_ssl_ca_file is not None:
            raise ValueError("Choose one database CA source")
        if self.database_ssl_mode == "disable":
            if self.environment == "production" or url.host not in {
                "127.0.0.1",
                "::1",
                "localhost",
            }:
                raise ValueError("Disabling database TLS requires non-production loopback")
            if self.database_ssl_ca_file is not None or self.database_ssl_ca_pem is not None:
                raise ValueError("DATABASE_SSL_CA_FILE and DATABASE_SSL_CA_PEM require verify-full")
        return self

    def validate_api(self) -> None:
        """HTTP-only requirements. Alembic needs no access to signing keys."""
        if self.environment != "production":
            return
        host = HttpUrl(self.clerk_issuer).host if self.clerk_issuer else None
        if (
            not host
            or host.rstrip(".").endswith(
                (".clerk.accounts.dev", ".clerk.dev", ".vercel.app", ".localhost")
            )
            or host in {"localhost", "127.0.0.1", "[::1]"}
        ):
            raise ValueError("Production requires a production Clerk issuer")
        if self.clerk_provider_namespace in {"clerk_dev", "dev", "development", "test"}:
            raise ValueError("Use a distinct production Clerk namespace")
        if (
            "cursor_signing_key" not in self.model_fields_set
            or len(self.cursor_signing_key.get_secret_value().strip()) < 32
        ):
            raise ValueError("Production requires a stable SLUICE_CURSOR_SIGNING_KEY")
        if self.webhook_encryption_key is None:
            raise ValueError("Production requires SLUICE_WEBHOOK_ENCRYPTION_KEY")
