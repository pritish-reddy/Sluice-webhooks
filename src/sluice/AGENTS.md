# Sluice backend

Read the [root guidance](../../AGENTS.md), [implementation checkpoint](../../docs/progress.md) and [build sequence](../../docs/roadmap.md). Run Python tools at the project root. The root is the only Git repository.

## Layout and ownership

- Keep `src/sluice` installable and imports free of startup work. Use `sluice.app.create_app` to compose FastAPI and feature routers. Keep probes outside the versioned business routes. Keep routes focused on HTTP. Put business decisions and transaction boundaries in services. Keep query helpers free of independent commits.
- Type function boundaries and handle optional values explicitly. Use SQLAlchemy 2.x `Mapped` and `mapped_column` for feature models.
- Start with `core`, `db`, `health`, `identity` and `workspaces` as needed. Avoid placeholder modules for future infrastructure.
- Use `sluice.core.config.Settings` as the single application configuration source, including Alembic and future worker entry points. Never parse dotenv or read environment variables in services. Inject settings in tests. Only `sluice.main.build_app` opts into `.env`. Use `Depends(get_settings)` from `sluice.core.lifespan` for request access. Keep the [settings reference](../../docs/contributing.md#application-settings) and `.env.example` aligned.
- Lifespan owns one `Database` per app and awaits engine disposal. Use `Depends(get_session)` from `sluice.db.dependencies` or `async with database.sessions()` outside HTTP. Each concurrent task needs its own session. Services own explicit transaction scopes. Closing a session rolls back unfinished work. Follow the [database conventions](../../docs/database.md#session-and-transaction-ownership).
- Resolve a human through a verified Clerk issuer and subject. Load current membership from PostgreSQL. Scope every tenant query, including list, count, update and delete operations. Keep FastAPI authoritative even when the Next.js proxy has authenticated the caller. Publisher keys grant only event publication. Require a verified human and fresh membership for management and history.
- Keep connection ownership short. Never await remote webhook delivery with a transaction open. A timeout can leave the external effect unknown. Tests, publication and replay must share the pinned [outbound transport](webhooks/transport.py). Preserve signed bytes and allocate each attempt under a delivery lock.

## HTTP contracts

Preserve the [ASGI order](../../docs/http-infrastructure.md#request-lifecycle). Use the generated request ID and log only reviewed fields. Keep cancellation observable in the request task and propagate failures after response start. Verify CORS on failures and keep probe responses aligned with OpenAPI. Configure explicit origins in browser tests.

## Local verification

Run `uv lock --check` and `uv sync --locked` at the root. Keep runtime dependencies separate from the `dev` group. Follow the [test layout](../../docs/testing.md#local-tests) and [contributor workflow](../../docs/contributing.md#verification).

| Check | Command |
| --- | --- |
| Lint | `uv run --locked ruff check .` |
| Formatting | `uv run --locked ruff format --check .` |
| Type checking | `uv run --locked mypy src` |
| Tests | `uv run --locked pytest -q` |
| Coverage | `uv run --locked pytest --cov=sluice --cov-report=term-missing` |
| Git hooks | `uv run --locked pre-commit run --all-files` |

Follow [local PostgreSQL setup](../../docs/contributing.md#local-postgresql) first. Run `uv run --locked pytest -q -m integration` against the disposable cluster. Report skipped database tests explicitly. Start locally with `uv run --locked uvicorn sluice.main:build_app --factory --host localhost --port 8000 --no-access-log` and verify [GET /health](../../docs/api.md#process-liveness) and [GET /ready](../../docs/api.md#database-readiness). Enter the registered lifespan context explicitly when using HTTPX ASGI transport in tests.

## Models and migrations

- Define models in their feature packages using [Base](db/base.py). Register each in [db/metadata.py](db/metadata.py) so Alembic discovers the full schema without importing FastAPI. Keep feature imports free of engine creation. Never run migrations or `create_all()` in app startup.
- Use database-generated BIGINT keys for joins and public UUIDs for external IDs. Follow the shared constraint naming convention and explicitly name checks. Avoid lazy loads and cascading deletes. Set `updated_at=func.now()` on changes. Keep related writes in one service transaction.
- Follow the [migration workflow](../../docs/contributing.md#database-migrations). Generate candidates against the disposable cluster at the previous head. Review both directions against the [schema](../../docs/database.md), including column defaults, constraints, data loss and dependency order. Use `Settings` and `Database` for online migrations.
- Test from empty, inspect the schema, reverse to base, reapply and compare `current` with `heads`. Run `alembic check` and real PostgreSQL failure cases. Keep destructive checks inside [isolated test schemas](../../tests/integration/test_foundation.py) or a verified empty disposable test target. Never reverse development or shared data for tests.

## Authentication checks

Verify a [signed-in Clerk session](../../docs/authentication.md) separately from synthetic tokens. Repeat the guarded [multi-connection tests](../../docs/testing.md#postgresql-integration) after changing identity or workspace code. Verify before checkout, end provisioning before workspace transactions and preserve membership filters on every page.

For any failed check, report the failing behavior and fix its cause. Keep test assertions and tenant checks intact. Never log credentials while debugging.
