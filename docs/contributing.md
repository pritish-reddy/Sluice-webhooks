# Contributor guide

[Documentation](README.md) / **Development**

Start with the [implementation checkpoint](progress.md). Work from the existing root `pyproject.toml` and `src/sluice` package. For WSL2, keep the clone in the Linux filesystem. Use a short-lived feature branch and keep future frontend work separate from the Python package.

## Set up a checkout

Use Git, [uv](https://docs.astral.sh/uv/getting-started/installation/) and Python 3.15. The first sync creates `.venv`, provisions the pinned Python version if needed and installs Sluice in editable mode with its runtime and `dev` dependencies. No manual activation, `.env` or database is needed.

```bash
git status --short --branch
uv --version
uv sync --locked
uv run --locked python --version
uv run --locked pre-commit install
```

The last command installs a hook in this checkout. Keep uv on your `PATH` for commits. The hooks run the locked Ruff and `pre-commit-hooks` tools. They check Python lint and formatting, validate YAML and TOML, and fix trailing whitespace and final newlines outside Markdown. Review and restage any fixes.

## Change dependencies

Use `uv add` for runtime dependencies and `uv add --dev` for development tools. After a manual dependency edit, run `uv lock` to refresh the lockfile, then `uv sync --locked`. Review and commit `pyproject.toml` and `uv.lock` together. Stable releases are required. Keep `.python-version`, `requires-python`, Ruff and mypy targets aligned when changing Python.

## Verification

Run `uv run --locked ruff format .` to format Python files. Review the diff, then run these checks from the root.

```bash
uv lock --check
uv sync --locked
uv run --locked ruff check .
uv run --locked ruff format --check .
uv run --locked mypy src
uv run --locked pytest -q
uv run --locked pytest --cov=sluice --cov-report=term-missing
uv run --locked pre-commit run --all-files
git diff --check
git diff --cached --check
```

Pre-commit checks tracked files. Stage new files before the final run and review the staged diff for local configuration or credentials. The [example environment](../.env.example) lists planned settings only.

**Pending database checks.** Once the Alembic environment exists, point it at a confirmed disposable PostgreSQL database. Check `uv run --locked alembic current` against `uv run --locked alembic heads` after `uv run --locked alembic upgrade head`. Inspect schema changes and exercise the relevant [failure cases](testing.md).

## Review a change

- Keep each branch focused. Describe the affected user, previous behavior, expected result and verification evidence.
- For docs, check relative links and heading anchors, render diagrams and validate JSON examples. Keep external URLs and synthetic examples distinct.
- For authorization, try the same request with a different workspace and a different recipient. For delivery work, identify the last committed write before every external call.
- Update contracts when behavior changes. Record meaningful alternatives in [the decisions directory](decisions/README.md). Avoid committing test credentials and local logs.

See [uv locking and syncing](https://docs.astral.sh/uv/concepts/projects/sync/) and [repository guidance](../AGENTS.md).
