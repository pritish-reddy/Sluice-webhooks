# Implementation checkpoint

[Documentation](README.md) / [Day 01](roadmap.md#day-01-checklist) · **06A complete** · Backend foundation still in progress

## Current state

- Sluice 0.1.0 is an installable `src/sluice` package. The generated CLI is gone. There is no server entry point. [Environment placeholders](../.env.example) are unused.
- Kept the original Python 3.15 pin, `requires-python >=3.15` and [uv_build](https://docs.astral.sh/uv/concepts/build-backend/) range `>=0.14.0,<0.15.0`. Stable dependencies resolved and imported, and both editable and wheel installs worked. No compatibility blocker was found on Linux x86-64.
- [Project metadata](../pyproject.toml) separates runtime and development dependencies. [uv.lock](../uv.lock) pins both. Ruff handles formatting and lint, mypy runs in strict mode, and pytest uses importlib with pytest-asyncio and pytest-cov. Local pre-commit hooks reuse the locked tools.

## Local evidence

Reproduce the [verification commands](contributing.md#verification) at the revision recorded by `git log -1 --format=%h -- docs/progress.md`. Tested with CPython 3.15.2 and uv 0.14.0 on Linux x86-64.

| Check | Result |
| --- | --- |
| Lock, locked sync, `uv pip check` | Passed, 57 installed packages compatible |
| Source distribution and wheel | Passed, isolated runtime install imported Sluice and all nine direct dependencies |
| Ruff lint and format, mypy, six hooks, Git whitespace checks | Passed |
| [Package smoke test](testing.md#local-tests) | 1 passed. Coverage reports 100% over zero statements and zero branches. |

## Next task

Implement the FastAPI application factory with typed settings and lifespan cleanup. Test invalid settings and shutdown behavior. Follow the [backend guide](../src/sluice/AGENTS.md) and [Day 01 checklist](roadmap.md#day-01-checklist).

PostgreSQL, probes, migrations, real Clerk verification and workspace isolation remain pending. Resolve the [identity and email questions](database.md#design-review) before the foundation migration. There is no delivery, frontend or deployment evidence.

Preserve the [proposed design](decisions/README.md). Scope data by workspace and recipient. Commit events and delivery intent together before direct sends. Workers and queues come later.
