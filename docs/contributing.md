# Contributor guide

[Documentation](README.md) / **Development**

The current checkout has a root `pyproject.toml`, a Python 3.15 pin and a sample CLI in `src/sluice/__init__.py`. Backend dependencies, a lockfile, migrations and application tests are pending. Start with the existing project. Running `uv init` again would create a competing scaffold.

## Inspect a checkout

From the root of a local clone, these commands inspect the starting state without installing dependencies.

```bash
git status --short --branch
git log -1 --oneline
cat .python-version
cat pyproject.toml
uv --version
```

For WSL2, keep the checkout in the Linux filesystem. Use a short-lived feature branch. Check runtime and build-backend compatibility before changing the current version pin. Keep the frontend separate from the Python package.

## First backend change

1. Check whether the selected Python version resolves the FastAPI, Uvicorn, Pydantic Settings, SQLAlchemy asyncio, asyncpg, Alembic and HTTPX dependencies. Document incompatibilities before changing the pin.
2. Configure development dependencies for Ruff, mypy, pytest and pytest-asyncio. Commit `uv.lock` with its matching project configuration.
3. Extend ignore rules before creating local secrets. Add an example configuration with placeholder values and a separate disposable test database. Review staged files for secrets.
4. Replace the sample CLI and update its package entry point as part of wiring the FastAPI factory. Record the actual local start command only after verifying it.

## Verification

Run the applicable checks below **after** the lockfile, dependencies and tool configuration exist. These commands are the planned development workflow.

```bash
uv sync --locked
uv run --locked ruff check .
uv run --locked ruff format --check .
uv run --locked mypy src
uv run --locked pytest -q
```

Point Alembic at a confirmed disposable PostgreSQL database before applying a new revision. Check `uv run --locked alembic current` against `uv run --locked alembic heads` after `uv run --locked alembic upgrade head`. Inspect schema changes and exercise the relevant [failure cases](testing.md).

## Review a change

- Keep each branch focused. Describe the affected user, previous behavior, expected result and verification evidence.
- For docs, check relative links and heading anchors, render diagrams and validate JSON examples. Keep external URLs and synthetic examples distinct.
- For authorization, try the same request with a different workspace and a different recipient. For delivery work, identify the last committed write before every external call.
- Update contracts when behavior changes. Record meaningful alternatives in [the decisions directory](decisions/README.md). Avoid committing test credentials and local logs.

See [uv locking and syncing](https://docs.astral.sh/uv/concepts/projects/sync/) and [repository guidance](../AGENTS.md).
