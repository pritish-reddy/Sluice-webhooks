# Implementation checkpoint

[Documentation](README.md) / [Day 01](roadmap.md#day-01-checklist) · **06C complete** · Backend foundation still in progress

## Current state

- **06C** · [Start the local clusters](contributing.md#local-postgresql) and [run Uvicorn](contributing.md#run-the-api). PostgreSQL 18.7 runs natively under WSL. Development and test have separate data directories, credentials and loopback ports 55432 and 55433. Docker Desktop's Linux daemon was unavailable.
- [Central settings](contributing.md#database-settings) require a redacted `DATABASE_URL`. Production and remote hosts require verified TLS. Each [lifespan](architecture.md#database-request-flow) owns a lazy async SQLAlchemy engine and session factory. The [default pool](database.md#connection-management) allows ten connections per process. Services own transactions. Public `/ready` runs `SELECT 1` with a three-second deadline.
- **06B** · `18ca1e2` introduced the factory, immutable settings, lifespan and independent public `/health`. Production rejects debug and hides API docs. Both probes are [documented](api.md#routes).
- **06A** · `8a52c68` established the installable `src/sluice` package and locked tools. [Project metadata](../pyproject.toml) and [uv.lock](../uv.lock) retain Python 3.15, `uv_build` 0.14, nine runtime and seven development dependencies.

## Local evidence

Reproduce the [verification commands](contributing.md#verification) at the revision recorded by `git log -1 --format=%h -- docs/progress.md`. Tested with CPython 3.15.2 and uv 0.14.0 on Linux x86-64.

| Check | Result |
| --- | --- |
| Lock, sync, Ruff lint and format, strict mypy, pre-commit and Git whitespace | Passed |
| [Automated tests](testing.md#postgresql-integration) | 60 passed, including 10 real PostgreSQL tests. 99% coverage, 148 statements covered, one partial branch |
| [Live outage drill](operations.md#local-database-outage) | Same API process. Health stayed 200. Readiness returned 200, 503 in 1.612 ms, then 200. A separate query succeeded after restoration |
| Local TLS | PostgreSQL negotiated TLS 1.3 with a temporary trusted CA. Untrusted CA rejected. No RDS test |

## Next task

**06D** · Set up Alembic using the same Pydantic settings and TLS policy. Resolve the [foundation design questions](database.md#design-review) before the first migration for users, external identities, workspaces and memberships. Verify upgrade and rollback only against the disposable test database.

No business tables or migrations exist. Readiness checks connectivity only. Authentication, tenancy, 06E middleware, delivery, frontend and deployment are pending.

Preserve the [proposed design](decisions/README.md). Scope data by workspace and recipient. Commit events and delivery intent together before direct sends. Workers and queues come later.
