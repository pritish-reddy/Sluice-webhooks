from collections.abc import AsyncIterator
from datetime import UTC, datetime
from uuid import UUID, uuid4

import pytest
from alembic import command
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import BigInteger, func, inspect, select, text, update
from sqlalchemy.engine import Connection
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncSession
from sqlalchemy.schema import CreateSchema

from sluice.core.config import Settings
from sluice.db.base import Base
from sluice.db.engine import Database
from sluice.identity.models import AuthIdentity, User
from sluice.workspaces.models import Workspace, WorkspaceMember

pytestmark = pytest.mark.integration


@pytest.fixture
async def empty_schema(database: Database) -> AsyncIterator[AsyncConnection]:
    """Keep all DDL and data inside one rolled-back, test-only transaction."""
    async with database.engine.connect() as connection:
        target = await connection.execute(
            text("SELECT current_database(), current_user, inet_server_port()")
        )
        assert target.one() == ("sluice_test", "sluice_test", 55433)
        schema = f"test_{uuid4().hex}"
        await connection.execute(CreateSchema(schema))
        await connection.execute(
            text("SELECT set_config('search_path', :schema, true)"), {"schema": schema}
        )
        assert await connection.scalar(text("SELECT current_schemas(false)")) == [schema]
        try:
            yield connection
        finally:
            await connection.rollback()


def migration_config(connection: Connection) -> Config:
    config = Config("alembic.ini")
    config.attributes["connection"] = connection
    return config


def verify_cycle(connection: Connection) -> None:
    config = migration_config(connection)
    assert ScriptDirectory.from_config(config).get_current_head() == "0003"
    assert inspect(connection).get_table_names() == []
    command.upgrade(config, "0001")
    tables = {"users", "auth_identities", "workspaces", "workspace_members"}
    inspector = inspect(connection)
    assert set(inspector.get_table_names()) == tables | {"alembic_version"}
    assert MigrationContext.configure(connection).get_current_revision() == "0001"
    for table in tables:
        pk = inspector.get_pk_constraint(table)
        assert pk["name"] == f"pk_{table}"
        assert pk["constrained_columns"] == ["id"]
        columns = {col["name"]: col for col in inspector.get_columns(table)}
        assert isinstance(columns["id"]["type"], BigInteger)
        assert columns["id"]["identity"]["always"] is True
    assert [c["name"] for c in inspector.get_check_constraints("workspace_members")] == [
        "ck_workspace_members_role"
    ]
    indexes = {i["name"]: i for i in inspector.get_indexes("workspace_members")}
    index = indexes["ix_workspace_members_user_id_workspace_id"]
    assert index["column_names"] == ["user_id", "workspace_id"]
    assert not index["unique"]

    command.upgrade(config, "0002")
    direct = {
        "applications",
        "api_keys",
        "endpoints",
        "endpoint_secrets",
        "endpoint_subscriptions",
        "events",
        "deliveries",
        "delivery_attempts",
    }
    assert set(inspect(connection).get_table_names()) == tables | direct | {"alembic_version"}
    command.upgrade(config, "head")
    reliability = {"delivery_jobs"}
    assert set(inspect(connection).get_table_names()) == (
        tables | direct | reliability | {"alembic_version"}
    )
    command.downgrade(config, "0002")
    assert set(inspect(connection).get_table_names()) == tables | direct | {"alembic_version"}
    command.downgrade(config, "0001")
    assert set(inspect(connection).get_table_names()) == tables | {"alembic_version"}
    command.downgrade(config, "base")
    assert MigrationContext.configure(connection).get_current_revision() is None
    assert set(inspect(connection).get_table_names()) <= {"alembic_version"}
    command.upgrade(config, "head")
    assert MigrationContext.configure(connection).get_current_revision() == "0003"
    command.check(config)


async def test_migration_cycle(empty_schema: AsyncConnection) -> None:
    await empty_schema.run_sync(verify_cycle)


@pytest.fixture
async def session(empty_schema: AsyncConnection, database: Database) -> AsyncIterator[AsyncSession]:
    await empty_schema.run_sync(lambda conn: command.upgrade(migration_config(conn), "head"))
    async with database.sessions(
        bind=empty_schema, join_transaction_mode="create_savepoint"
    ) as session:
        yield session


async def assert_rejected(session: AsyncSession, row: Base, sqlstate: str, constraint: str) -> None:
    with pytest.raises(IntegrityError) as failure:
        async with session.begin_nested():
            session.add(row)
            await session.flush()
    assert_violation(failure.value, sqlstate, constraint)


def assert_violation(failure: IntegrityError, sqlstate: str, constraint: str) -> None:
    # asyncpg's original PostgreSQL error carries structured diagnostics.
    assert failure.orig is not None
    error = failure.orig.__cause__
    assert getattr(error, "sqlstate", None) == sqlstate
    assert getattr(error, "constraint_name", None) == constraint


async def test_generated_values_and_independent_memberships(session: AsyncSession) -> None:
    user = User()
    first = Workspace(name="First", slug="first")
    second = Workspace(name="Second", slug="second")
    session.add_all([user, first, second])
    await session.flush()
    assert user.email is None
    assert all(isinstance(row.public_id, UUID) for row in (user, first, second))
    assert first.public_id != second.public_id
    identity = AuthIdentity(user_id=user.id, provider="issuer-a", provider_user_id="subject")
    owner = WorkspaceMember(workspace_id=first.id, user_id=user.id, role="owner")
    member = WorkspaceMember(workspace_id=second.id, user_id=user.id)
    session.add_all([identity, owner, member])
    await session.commit()

    assert all(row.id > 0 for row in (user, first, second, identity, owner, member))
    assert owner.id != member.id
    assert identity.last_login_at is None
    now = await session.scalar(select(func.now()))
    assert now is not None and now.utcoffset() is not None
    assert user.created_at == user.updated_at == first.created_at == first.updated_at == now
    assert identity.created_at == owner.joined_at == member.joined_at == now
    roles = await session.execute(
        select(Workspace.slug, WorkspaceMember.role)
        .join(WorkspaceMember)
        .where(WorkspaceMember.user_id == user.id)
        .order_by(Workspace.slug)
    )
    assert roles.all() == [("first", "owner"), ("second", "member")]


async def test_updates_set_modification_time_explicitly(session: AsyncSession) -> None:
    past = datetime(2000, 1, 1, tzinfo=UTC)
    user = User(created_at=past, updated_at=past)
    workspace = Workspace(name="Before", slug="before", created_at=past, updated_at=past)
    session.add_all([user, workspace])
    await session.flush()
    await session.execute(
        update(User).where(User.id == user.id).values(full_name="After", updated_at=func.now())
    )
    await session.execute(
        update(Workspace)
        .where(Workspace.id == workspace.id)
        .values(name="After", updated_at=func.now())
    )
    await session.refresh(user)
    await session.refresh(workspace)
    assert user.created_at == workspace.created_at == past
    now = await session.scalar(select(func.now()))
    assert user.updated_at == workspace.updated_at == now
    assert user.updated_at > past


async def test_public_ids_and_workspace_slug_are_unique(session: AsyncSession) -> None:
    user = User()
    workspace = Workspace(name="First", slug="first")
    session.add_all([user, workspace])
    await session.flush()
    await assert_rejected(session, User(public_id=user.public_id), "23505", "uq_users_public_id")
    await assert_rejected(
        session,
        Workspace(public_id=workspace.public_id, name="Other", slug="other"),
        "23505",
        "uq_workspaces_public_id",
    )
    await assert_rejected(
        session, Workspace(name="Other", slug=workspace.slug), "23505", "uq_workspaces_slug"
    )


async def test_identity_key_is_provider_and_subject(session: AsyncSession) -> None:
    first = User(email="shared@example.test")
    second = User(email=first.email)
    session.add_all([first, second])
    await session.flush()
    session.add_all(
        [
            AuthIdentity(user_id=first.id, provider="issuer-a", provider_user_id="subject"),
            AuthIdentity(user_id=second.id, provider="issuer-b", provider_user_id="subject"),
        ]
    )
    await session.flush()
    await assert_rejected(
        session,
        AuthIdentity(user_id=second.id, provider="issuer-a", provider_user_id="subject"),
        "23505",
        "uq_auth_identity_provider",
    )
    await assert_rejected(
        session,
        AuthIdentity(user_id=-1, provider="issuer-a", provider_user_id="missing"),
        "23503",
        "fk_auth_identities_user_id_users",
    )


async def test_membership_pair_and_foreign_keys(session: AsyncSession) -> None:
    user = User()
    workspace = Workspace(name="First", slug="first")
    session.add_all([user, workspace])
    await session.flush()
    session.add(WorkspaceMember(workspace_id=workspace.id, user_id=user.id))
    await session.flush()
    await assert_rejected(
        session,
        WorkspaceMember(workspace_id=workspace.id, user_id=user.id, role="owner"),
        "23505",
        "uq_workspace_member",
    )
    await assert_rejected(
        session,
        WorkspaceMember(workspace_id=workspace.id, user_id=-1),
        "23503",
        "fk_workspace_members_user_id_users",
    )
    await assert_rejected(
        session,
        WorkspaceMember(workspace_id=-1, user_id=user.id),
        "23503",
        "fk_workspace_members_workspace_id_workspaces",
    )


async def test_invalid_role_rolls_back_workspace_creation(session: AsyncSession) -> None:
    user = User()
    session.add(user)
    await session.commit()
    with pytest.raises(IntegrityError) as failure:
        async with session.begin():
            workspace = Workspace(name="Invalid", slug="invalid")
            session.add(workspace)
            await session.flush()
            session.add(WorkspaceMember(workspace_id=workspace.id, user_id=user.id, role="admin"))
    assert_violation(failure.value, "23514", "ck_workspace_members_role")
    assert await session.scalar(select(Workspace)) is None
    assert await session.scalar(select(WorkspaceMember)) is None
    assert await session.scalar(select(User)) is user


async def test_concurrent_migration_refused(
    empty_schema: AsyncConnection, postgres_settings: Settings
) -> None:
    await empty_schema.run_sync(lambda conn: command.current(migration_config(conn)))
    other = Database(postgres_settings)
    try:
        async with other.engine.begin() as conn:
            with pytest.raises(RuntimeError, match="Another Sluice migration"):
                await conn.run_sync(lambda sync: command.current(migration_config(sync)))
    finally:
        await other.engine.dispose()
