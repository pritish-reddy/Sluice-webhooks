import asyncio
import ssl

from sqlalchemy import text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from sluice.core.config import Settings


class Database:
    """One lazy SQLAlchemy pool and session factory per application lifespan."""

    def __init__(self, settings: Settings) -> None:
        tls: ssl.SSLContext | bool = False
        if settings.database_ssl_mode == "verify-full":
            try:
                pem = settings.database_ssl_ca_pem
                tls = ssl.create_default_context(
                    cafile=settings.database_ssl_ca_file,
                    cadata=pem.get_secret_value() if pem else None,
                )
            except OSError, ValueError:
                raise ValueError("Cannot load database CA certificates") from None

        self.engine = create_async_engine(
            settings.database_url.get_secret_value(),
            pool_size=settings.database_pool_size,
            max_overflow=settings.database_max_overflow,
            pool_timeout=settings.database_pool_timeout,
            pool_recycle=settings.database_pool_recycle,
            pool_pre_ping=settings.database_pool_pre_ping,
            connect_args={
                "timeout": settings.database_connect_timeout,
                "command_timeout": settings.database_command_timeout,
                "ssl": tls,
                # Keep managed objects out of Supabase's exposed public schema.
                "server_settings": (
                    {"search_path": "sluice"} if settings.environment == "production" else {}
                ),
            },
            echo=False,
            hide_parameters=True,
        )
        self.sessions = async_sessionmaker(
            self.engine, expire_on_commit=False, autoflush=False, close_resets_only=False
        )
        self.readiness_timeout = settings.database_readiness_timeout

    async def is_ready(self) -> bool:
        try:
            async with asyncio.timeout(self.readiness_timeout), self.engine.connect() as connection:
                result: object = await connection.scalar(text("SELECT 1"))
                return result == 1
        except Exception:
            # Driver failures can escape SQLAlchemy during connect. Never return their details.
            # Task cancellation is a BaseException and must propagate.
            return False
