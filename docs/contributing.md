# Contributor guide

[Documentation](README.md) / **Development**

Start with the [implementation checkpoint](progress.md). Work from the existing root `pyproject.toml` and `src/sluice` package. For WSL2, keep the clone in the Linux filesystem. Use a short-lived feature branch and keep future frontend work separate from the Python package.

## Set up a checkout

Use Git, [uv](https://docs.astral.sh/uv/getting-started/installation/) and Python 3.15. The first sync creates `.venv`, provisions the pinned Python version if needed and installs Sluice in editable mode with its runtime and `dev` dependencies. Sync requires no manual activation or database. The server needs database settings and the full suite needs a separate PostgreSQL instance.

```bash
git status --short --branch
uv --version
uv sync --locked
uv run --locked python --version
uv run --locked pre-commit install
```

The last command installs a hook in this checkout. Keep uv on your `PATH` for commits. The hooks run the locked Ruff and `pre-commit-hooks` tools. They check Python lint and formatting, validate YAML and TOML, and fix trailing whitespace and final newlines outside Markdown. Review and restage any fixes.

## Local PostgreSQL

Use the native Linux or WSL2 PostgreSQL server and client binaries. The helper needs Bash, `pg_config` pointing to the server binaries and `openssl`. Verified with PostgreSQL 18.7. Run as your regular Linux user from the checkout. Ports 55432 and 55433 must be free on first start. The helper leaves the system cluster on 5432 alone.

```bash
bash scripts/postgres.sh dev start
bash scripts/postgres.sh test start
bash scripts/postgres.sh dev status
bash scripts/postgres.sh test status
```

| Target | Loopback port | Private data directory | Generated configuration |
| --- | --- | --- | --- |
| Persistent development | 55432 | `.pgdata/dev` | `.env` |
| Disposable integration | 55433 | `.pgdata/test` | `.env.test` |

[The helper](../scripts/postgres.sh) initializes separate clusters on first start and creates a dedicated login, database and random password for each. Start before creating `.env`. It refuses to overwrite an existing file during setup. Keep any existing configuration private and preserve it separately before initializing. Add overrides to the generated file as needed. Never print or commit these files.

Stop only the selected cluster with `bash scripts/postgres.sh test stop` or `bash scripts/postgres.sh dev stop`. Start again with the same `start` command. Stop preserves data. The test database can be stopped for [outage drills](operations.md#local-database-outage) without touching development.

**Troubleshooting.** Check `pg_config --bindir` for `initdb` and `pg_ctl`. If startup fails, check `ss -Hltn` for port conflicts and inspect the target's private `server.log` locally. Leave unrelated services running. For a persistent 503, check the target, inherited database overrides, pool pressure and [TLS policy](security.md#database-credentials-and-tls). Never paste secrets or full connection strings into diagnostics.

## Database migrations

Run from the Git root. [Alembic](../migrations/env.py) uses the same `Settings` and TLS configuration as the application. Online commands read the process environment. Use uv's explicit file selection locally in a shell without inherited `DATABASE_*`, `SLUICE_*` or `UV_ENV_FILE` overrides. Confirm the cluster, role and database before any write. The API never migrates on startup. A successful readiness probe establishes connectivity only.

### Verify on the disposable cluster

Start the test cluster as [above](#local-postgresql). Confirm `.env.test` selects test mode, loopback port 55433 and `sluice_test` for both database and role. Use a dedicated database with no unrelated objects. Never display the URL. The first two commands can run without credentials.

```bash
uv run --locked alembic heads
uv run --locked alembic upgrade head --sql
uv run --locked --env-file .env.test alembic current
uv run --locked --env-file .env.test alembic upgrade head
uv run --locked --env-file .env.test alembic current
uv run --locked --env-file .env.test alembic check
uv run --locked pytest -q tests/integration/test_foundation.py
```

Expect no initial revision on a fresh database, then `0002 (head)` and no new upgrade operations. `check` compares registered metadata with the database at head. Review checks, defaults, identity columns and constraint names separately. The [integration tests](testing.md#postgresql-integration) repeat the migration cycle in a fresh schema inside a rolled-back transaction.

**Manual reversal deletes all twelve application tables.** Use only on the confirmed disposable test cluster immediately after a fresh upgrade, with all twelve tables empty and no other clients. Otherwise use the isolated tests above. Never reverse development or shared data for this check.

```bash
uv run --locked --env-file .env.test alembic downgrade base
uv run --locked --env-file .env.test alembic current
uv run --locked --env-file .env.test alembic upgrade head
uv run --locked --env-file .env.test alembic current
uv run --locked --env-file .env.test alembic check
```

At base, `current` reports no revision. An empty `alembic_version` table may remain. After reapplying, compare `current` to `heads` again.

### Prepare development

Start the persistent cluster and confirm the generated `.env` targets `127.0.0.1:55432` with database and role `sluice_dev`. Inspect the current revision before applying reviewed forward migrations. Stop if the database or its contents are unexpected.

```bash
uv run --locked --env-file .env alembic current
uv run --locked --env-file .env alembic upgrade head
uv run --locked --env-file .env alembic check
```

### Author a revision

Start with the disposable database at the previous head, change the feature models and register them in [the metadata module](../src/sluice/db/metadata.py). Generate a candidate with `uv run --locked --env-file .env.test alembic revision --autogenerate -m "describe the schema change"`. Inspect both directions, dependencies, names and any proposed drops against [the schema](database.md). Format the revision and run the migration checks before using it elsewhere.

## Run the API

From the repository root, start Uvicorn on loopback.

```bash
uv run --locked uvicorn sluice.main:build_app --factory --host localhost --port 8000 --no-access-log
```

Use `curl http://localhost:8000/health` in another terminal. Expect HTTP 200 and `{"status":"ok"}`. In development, open [Swagger UI](http://localhost:8000/docs), [ReDoc](http://localhost:8000/redoc) or the [OpenAPI schema](http://localhost:8000/openapi.json). Stop with Ctrl+C and check for completed shutdown.

### Next.js dashboard

Use [the web setup](../web/README.md) with npm in `web/` and the existing [Clerk application](authentication.md#local-browser-smoke-test). Keep the backend and frontend environment files separate. Run `npm ci`, `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` in `web/`. Commit `web/package-lock.json` alongside Node dependency changes.

For interface changes follow the [visual review](frontend.md#browser-review) and [browser commands](../web/README.md#verification). Keep captures outside the repository. Regenerate `npm run docs:reference` in `web/` against development FastAPI on localhost:8000 when routes change. Review generated fields and corresponding examples.

The [GitHub Actions checks](deployment.md#release-boundaries) follow the same package boundaries. See [the cleanup matrix and hosted jobs](testing.md#production-cleanup) for a verified example.

## Application settings

The server reads the optional UTF-8 `.env` in its working directory at creation. Use the [example](../.env.example) for local overrides. Process variables take precedence over file values. Explicit `Settings(...)` arguments take precedence over both. Restart to apply changes. Use only public metadata for the application name and version.

| Variable | Default | Behavior |
| --- | --- | --- |
| `SLUICE_APP_NAME` | `Sluice` | Nonblank OpenAPI title |
| `SLUICE_ENVIRONMENT` | `development` | `development`, `test` or `production` |
| `SLUICE_DEBUG` | `false` | Enabling debug in production fails startup |
| `SLUICE_APP_VERSION` | Installed package version | Nonblank OpenAPI version |
| `SLUICE_API_PREFIX` | `/v1` | `/v` plus a positive integer without leading zeros, used by all dashboard routes |
| `SLUICE_DOCS_ENABLED` | `true` | Enables schema and documentation pages in development and test. Production always hides them. |
| `SLUICE_CURSOR_SIGNING_KEY` | Random locally, required in production | Set one high-entropy secret of at least 32 characters across replicas to preserve pagination across requests and restarts |
| `SLUICE_CORS_ALLOWED_ORIGINS` | [Environment defaults](http-infrastructure.md#cors) | JSON array or comma-separated origins. Use `[]` to disable locally. The production server requires only `https://sluice.site` |

The server ignores unrelated dotenv entries and rejects unknown `SLUICE_` names in that file. The direct application factory skips dotenv loading. Tests supply controlled settings. See [Clerk settings and browser smoke test](authentication.md) for the required production configuration. Local probes work without Clerk.

## Webhook configuration

The [example](../.env.example) leaves the encryption key unset, so endpoint issuance is disabled by default. An empty destination list means no hostname allowlist; the public-HTTPS and DNS checks still apply. Preserve existing private files. After confirming the development target, follow [Prepare development](#prepare-development) to apply revision `0002`. No startup migration occurs.

| Variable | Default | Meaning |
| --- | --- | --- |
| `SLUICE_WEBHOOK_ENCRYPTION_KEY` | Absent locally, required in production | Fernet key kept outside PostgreSQL. Required for endpoint issuance, decryption and rotation |
| `SLUICE_WEBHOOK_DESTINATIONS` | `[]` | Optional JSON array of up to 100 exact HTTPS URLs or hostnames. Empty allows any public HTTPS hostname; a hostname entry allows any path and port on that exact host. |
| `SLUICE_WEBHOOK_MAX_ENDPOINTS` | 10 | Per application including disabled endpoints and per-event fan-out, range 1–50 |
| `SLUICE_WEBHOOK_REQUESTS_PER_MINUTE` | 30 | Rolling 60 s budget for publications, tests and replays across one API process, range 1–600 |
| `SLUICE_WEBHOOK_CONCURRENCY` | 4 | Per process, range 1–32 |
| `SLUICE_WEBHOOK_TIMEOUT` | 5 | Seconds per destination including DNS and response, positive through 15 |
| `SLUICE_WEBHOOK_BODY_LIMIT` | 65536 | Request and serialized transmission bytes, range 1024–524288 |
| `SLUICE_WEBHOOK_RESPONSE_LIMIT` | 8192 | Raw response read cap in bytes, range 1–65536 |

For local development generate a key once in a private file outside the repository. This command refuses to overwrite an existing file and avoids terminal disclosure. Disable shell tracing. Keep a secure backup of the encryption key for as long as the database is in use. Replacing this key requires re-encrypting existing secrets. Endpoint rotation changes only one endpoint's signing material.

```bash
mkdir -p "$HOME/.config/sluice"
uv run --locked python -c 'import os, pathlib, cryptography.fernet as f; p=pathlib.Path.home()/".config/sluice/webhook.key"; fd=os.open(p,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600); os.write(fd,f.Fernet.generate_key()); os.close(fd)'
export SLUICE_WEBHOOK_ENCRYPTION_KEY="$(cat "$HOME/.config/sluice/webhook.key")"
export SLUICE_WEBHOOK_DESTINATIONS='["https://receiver.example/hook"]'
```

The empty list accepts any public HTTPS destination. To restrict destinations, set entries to exact URLs such as `https://receiver.example/hook` or hostnames such as `webhook.site`. A hostname entry allows every path and port on that exact hostname, but not subdomains. The allowlist is global to the API, so a shared receiver such as webhook.site can receive every workspace's events sent to paths users register. Use synthetic payloads only. Never store secrets in destination URLs. For an isolated demonstration without an external host use the [receiver test](webhooks.md#local-receiver).

## Database settings

Use the unprefixed variables below in the same Pydantic `Settings` model. Keep credentials in private configuration. The initial limits bound waiting and concurrency during development. Tune against the [connection budget](database.md#connection-management) and measured workload.

| Variable | Default | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | Required | `postgresql+asyncpg` with percent-encoded user and password, host, optional port and database. No URL query parameters or fragments |
| `DATABASE_POOL_SIZE` | 5 | Persistent pool size, 1–100 |
| `DATABASE_MAX_OVERFLOW` | 5 | Temporary connections, 0–100 |
| `DATABASE_POOL_TIMEOUT` | 10 s | Checkout wait |
| `DATABASE_POOL_RECYCLE` | 1800 s | Recycle aged connections on checkout, 1–86400 s |
| `DATABASE_POOL_PRE_PING` | true | Check reused connections before checkout |
| `DATABASE_CONNECT_TIMEOUT` | 5 s | Driver connection establishment |
| `DATABASE_COMMAND_TIMEOUT` | 15 s | Driver command execution |
| `DATABASE_READINESS_TIMEOUT` | 3 s | Overall probe deadline, positive and at most 30 s |
| `DATABASE_SSL_MODE` | `verify-full` | Only non-production loopback may select `disable` |
| `DATABASE_SSL_CA_PEM` | Absent | Multiline trusted PEM certificate for `verify-full` when no file can be mounted. Mutually exclusive with a CA file |
| `DATABASE_SSL_CA_FILE` | System trust | Optional trusted CA bundle for `verify-full` |

Pool, connection and command timeouts must be positive and at most 300 seconds. The [example](../.env.example) documents safe placeholders. Keep the generated `disable` setting for the two isolated local clusters. Managed databases require [verified TLS](security.md#database-credentials-and-tls).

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
uv run --locked pytest -q -m integration
uv run --locked pytest --cov=sluice --cov-report=term-missing
uv run --locked pre-commit run --all-files
git diff --check
git diff --cached --check
```

Pre-commit checks tracked files. Stage new files before the final run and review the staged diff for local configuration or credentials.

For model or revision changes, also run the [database migration checks](#database-migrations) and exercise the relevant [failure cases](testing.md).

### Production image

Use Linux containers, Bash and OpenSSL. From the repository root, run the following without any release credentials.

```bash
uv build --no-sources
docker build -t sluice:local .
bash scripts/smoke-container.sh sluice:local 17.12
bash scripts/smoke-container.sh sluice:local 18.7
```

The [smoke test](../scripts/smoke-container.sh) creates a private Docker network, temporary PostgreSQL, a locally signed certificate and random secrets. It uses no host database ports. It checks non-root startup, a dynamic port, TLS rejection, connectivity, migrations, schema and role isolation, an outage, correlation and shutdown. An exit trap removes temporary containers, volumes, network and certificate files. [GitHub verification](../.github/workflows/verify.yml) also runs [a separate database job](../scripts/ci-postgres.sh) in a fresh checkout for each of PostgreSQL 17.12 and 18.7 listening on 55433. The native local default stays 18.7. Never replace your local `.env.test` to run that script.

## Documentation contributions

Found a typo, broken link, unclear instruction or outdated claim? For a small correction, submit a focused pull request. If the issue needs clarification about how the product works, open an issue first and include the page and section, what seems wrong, and the change you suggest.

Edit the existing page where possible. Keep the writing clear and natural, check claims against the implementation or recorded evidence, and label planned or unverified behavior honestly. Use synthetic examples only; do not include credentials, private payloads, local configuration or unreviewed screenshots.

Before submitting, check relative links and heading anchors, render any affected diagrams, validate changed JSON examples and run `git diff --check`. In the pull request, name the affected pages and report the checks you ran. Full application tests are not needed for a docs-only change unless it changes something those tests verify.

## Review a change

- Keep each branch focused. Describe the affected user, previous behavior, expected result and verification evidence.
- For docs, check relative links and heading anchors, render diagrams and validate JSON examples. Keep external URLs and synthetic examples distinct.
- For authorization, try the same request with a different workspace and a different recipient. For delivery work, identify the last committed write before every external call.
- Update contracts when behavior changes. Record meaningful alternatives in [the decisions directory](decisions/README.md). Avoid committing test credentials and local logs.

See [uv locking and syncing](https://docs.astral.sh/uv/concepts/projects/sync/) and [repository guidance](../AGENTS.md).
