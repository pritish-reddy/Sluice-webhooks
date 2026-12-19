# Implementation checkpoint

[Documentation](README.md) / [Day 01](roadmap.md#day-01-checklist) · **06B complete** · Backend foundation still in progress

## Current state

- **06B** · [Start Uvicorn](contributing.md#run-the-api) with `sluice.main:build_app --factory`. The [application factory](architecture.md#local-application) accepts frozen settings, binds them for the lifespan and serves public [GET /health](api.md#process-liveness). The only advertised operation returns `{"status":"ok"}`.
- [Configuration](contributing.md#application-settings) uses `SLUICE_` variables. Only the server factory reads `.env`. Production rejects debug mode and hides the schema and documentation pages. No external resources are initialized.
- **06A** · Sluice 0.1.0 remains an installable `src/sluice` package with nine runtime and seven development dependencies (commit `8a52c68`).
- Kept the original Python 3.15 pin, `requires-python >=3.15` and [uv_build](https://docs.astral.sh/uv/concepts/build-backend/) range `>=0.14.0,<0.15.0`. Stable dependencies resolved and imported, and both editable and wheel installs worked. No compatibility blocker was found on Linux x86-64.
- [Project metadata](../pyproject.toml) separates runtime and development dependencies. [uv.lock](../uv.lock) pins both. Ruff handles formatting and lint, mypy runs in strict mode with Pydantic's bundled plugin, and pytest uses importlib with pytest-asyncio and pytest-cov. Local pre-commit hooks reuse the locked tools.

## Local evidence

Reproduce the [verification commands](contributing.md#verification) at the revision recorded by `git log -1 --format=%h -- docs/progress.md`. Tested with CPython 3.15.2 and uv 0.14.0 on Linux x86-64.

| Check | Result |
| --- | --- |
| 06A packaging | Passed, isolated wheel install imported Sluice and all nine direct dependencies |
| 06B local checks | Lock, locked sync, Ruff lint and format, mypy, six hooks and Git whitespace checks passed |
| [Automated tests](testing.md#local-tests) | 19 passed. 55 statements and 4 branches covered, none missed |
| 06B loopback HTTP | Uvicorn on `127.0.0.1:8000` started and shut down cleanly. Health, OpenAPI, Swagger UI and ReDoc returned 200. `/ready` and `/v1/me` returned 404 |

## Next task

**06C** · Add PostgreSQL connection management to the lifespan and implement bounded `GET /ready` checks. Verify 200 when connected, 503 during an outage, recovery after restoration and independent liveness throughout. Follow the [backend guide](../src/sluice/AGENTS.md).

No 06B blockers remain. Migrations, Clerk verification, workspace isolation and 06E middleware are pending. Resolve the [identity and email questions](database.md#design-review) before the foundation migration. There is no delivery, frontend or deployment evidence.

Preserve the [proposed design](decisions/README.md). Scope data by workspace and recipient. Commit events and delivery intent together before direct sends. Workers and queues come later.
