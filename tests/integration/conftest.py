from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from cryptography.fernet import Fernet
from httpx import ASGITransport, AsyncClient
from pydantic import SecretStr
from sqlalchemy import event, text
from sqlalchemy.engine import Connection, make_url
from sqlalchemy.schema import CreateSchema, DropSchema

from sluice.app import create_app
from sluice.core.config import Settings
from sluice.db.engine import Database
from tests.integration.portal import Portal, verify_target
from tests.signing import SigningKey


@pytest.fixture
def postgres_settings(monkeypatch: pytest.MonkeyPatch) -> Settings:
    """Opt in only through the isolated test file, never the developer's .env."""
    test_file = Path(".env.test")
    if not test_file.is_file():
        pytest.skip("Start the disposable cluster with bash scripts/postgres.sh test start")
    monkeypatch.delenv("DATABASE_URL")
    settings = Settings(_env_file=test_file, database_pool_size=1, database_max_overflow=0)
    url = make_url(settings.database_url.get_secret_value())
    if (
        settings.environment != "test"
        or url.host != "127.0.0.1"
        or url.port != 55433
        or url.database != "sluice_test"
        or url.username != "sluice_test"
    ):
        pytest.fail("Refusing integration tests outside the isolated Sluice test cluster")
    return settings


@pytest.fixture
async def database(postgres_settings: Settings) -> AsyncIterator[Database]:
    db = Database(postgres_settings)
    try:
        yield db
    finally:
        await db.engine.dispose()


def migrate(conn: Connection) -> None:
    config = Config("alembic.ini")
    config.attributes["connection"] = conn
    command.upgrade(config, "head")


@pytest.fixture
async def portal(
    request: pytest.FixtureRequest,
    clerk_configuration: None,
    postgres_settings: Settings,
    database: Database,
) -> AsyncIterator[Portal]:
    schema = f"test_{uuid4().hex}"
    async with database.engine.begin() as conn:
        await verify_target(conn)
        await conn.execute(CreateSchema(schema))
        await conn.execute(
            text("SELECT set_config('search_path', :schema, true)"), {"schema": schema}
        )
        assert await conn.scalar(text("SELECT current_schemas(false)")) == [schema]
        await conn.run_sync(migrate)

    try:
        settings = postgres_settings.model_copy(
            update={
                "database_pool_size": getattr(request, "param", 3),
                "webhook_encryption_key": SecretStr(Fernet.generate_key().decode()),
                "webhook_destinations": tuple(f"http://127.0.0.1:19876/{i}" for i in range(12)),
            }
        )
        app = create_app(settings)
        async with (
            app.router.lifespan_context(app),
            AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client,
        ):
            db: Database = app.state.database

            @event.listens_for(db.engine.sync_engine, "do_connect")
            def select_schema(
                dialect: object, record: object, args: list[Any], params: dict[str, Any]
            ) -> None:
                params["server_settings"] = {"search_path": schema}

            async with db.engine.connect() as conn:
                await verify_target(conn)
                assert await conn.scalar(text("SELECT current_schemas(false)")) == [schema]

            signer = SigningKey()
            app.state.verifier = signer.verifier(settings)
            yield Portal(app, client, db, signer)
    finally:
        async with database.engine.begin() as conn:
            await verify_target(conn)
            await conn.execute(DropSchema(schema, cascade=True))


@pytest.fixture
async def worker_portal(
    request: pytest.FixtureRequest,
    clerk_configuration: None,
    postgres_settings: Settings,
    database: Database,
) -> AsyncIterator[Portal]:
    schema = f"test_{uuid4().hex}"
    async with database.engine.begin() as conn:
        await verify_target(conn)
        await conn.execute(CreateSchema(schema))
        await conn.execute(
            text("SELECT set_config('search_path', :schema, true)"), {"schema": schema}
        )
        assert await conn.scalar(text("SELECT current_schemas(false)")) == [schema]
        await conn.run_sync(migrate)

    try:
        overrides: dict[str, Any] = {
            "database_pool_size": 4,
            "webhook_delivery_mode": "worker",
            "webhook_encryption_key": SecretStr(Fernet.generate_key().decode()),
            "webhook_destinations": tuple(f"http://127.0.0.1:19876/{i}" for i in range(12)),
        }
        if hasattr(request, "param") and isinstance(request.param, dict):
            overrides.update(request.param)
        settings = postgres_settings.model_copy(update=overrides)
        app = create_app(settings)
        async with (
            app.router.lifespan_context(app),
            AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client,
        ):
            db: Database = app.state.database

            @event.listens_for(db.engine.sync_engine, "do_connect")
            def select_schema(
                dialect: object, record: object, args: list[Any], params: dict[str, Any]
            ) -> None:
                params["server_settings"] = {"search_path": schema}

            signer = SigningKey()
            app.state.verifier = signer.verifier(settings)
            yield Portal(app, client, db, signer)
    finally:
        async with database.engine.begin() as conn:
            await verify_target(conn)
            await conn.execute(DropSchema(schema, cascade=True))
