"""Run Alembic independently of the HTTP application."""

import asyncio
from logging.config import fileConfig

from alembic import context
from sqlalchemy import text
from sqlalchemy.engine import Connection

from sluice.core.config import Settings
from sluice.db.engine import Database
from sluice.db.metadata import metadata


def migrate(connection: Connection, *, production: bool = False) -> None:
    context.configure(
        connection=connection,
        target_metadata=metadata,
        compare_type=True,
        compare_server_default=True,
    )
    with context.begin_transaction():
        if production and connection.scalar(text("SELECT current_schema()")) != "sluice":
            raise RuntimeError("Production migrations require the private sluice schema")
        # PostgreSQL releases this database-local lock on commit, rollback or disconnect.
        if not connection.scalar(text("SELECT pg_try_advisory_xact_lock(736586221, 1)")):
            raise RuntimeError("Another Sluice migration is running")
        context.run_migrations()


async def run_online() -> None:
    settings = Settings()
    database = Database(settings)
    try:
        async with database.engine.connect() as connection:
            await connection.run_sync(migrate, production=settings.environment == "production")
    finally:
        await database.engine.dispose()


def run() -> None:
    config = context.config
    connection = config.attributes.get("connection")
    if connection is None and config.config_file_name is not None:
        fileConfig(config.config_file_name, disable_existing_loggers=False)

    if context.is_offline_mode():
        context.configure(dialect_name="postgresql", target_metadata=metadata, literal_binds=True)
        with context.begin_transaction():
            context.run_migrations()
    elif connection is not None:
        # A caller using AsyncConnection.run_sync owns the connection and transaction.
        migrate(connection)
    else:
        asyncio.run(run_online())


run()
