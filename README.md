# Sluice

**Outbound webhooks for SaaS teams.** Publish a business event once, route it to the right customer and see what happened at each destination.

[Documentation](docs/README.md) · [API reference](docs/api.md) · [Architecture](docs/architecture.md) · [Contributing](docs/contributing.md)

> **Local direct MVP** · [Sluice web](web/README.md) includes a public site, [developer guides](http://localhost:3000/docs) and a Clerk-protected console. Manage workspaces, keys, applications and endpoints, inspect deliveries and replay eligible outcomes. The publishing playground generates server-side requests. [FastAPI](docs/api.md#direct-webhook-api) owns authorization and delivery. See the [checkpoint](docs/progress.md) for verification and release limits.

## Architecture

| Package | Runs locally | Planned hosting |
| --- | --- | --- |
| `web/` | Next.js, React, strict TypeScript and Tailwind CSS | Vercel |
| Root Python project | FastAPI, Uvicorn, async SQLAlchemy and asyncpg | Railway |
| Schema | Alembic and native WSL PostgreSQL | Supabase PostgreSQL |
| Identity | Clerk development instance and FastAPI authorization | Separate production Clerk instance |

The browser passes Clerk sessions to FastAPI. Only the backend resolves local identities and checks workspace access. See the [deployment diagram](docs/deployment.md) and [roadmap](docs/roadmap.md). The [verification workflow](.github/workflows/verify.yml) covers both packages and a production container. Hosted checks are pending. The API supports publisher credentials, recipients, approved destinations, signed direct sends, history, manual replay and overview metrics. Automatic recovery remains future work.

## A signed offer, three destinations

A signing platform publishes `document.completed` for HireStack. The same event goes to three of HireStack’s services. Support gets a different answer for each one.

| Destination | Observed result | Next action |
| --- | --- | --- |
| HR | HTTP 204 | Record the acknowledgement. |
| Audit | HTTP 503 | Keep the failed attempt. Retry under the recovery policy when available. |
| Analytics | Timeout | Check the receiver by delivery ID before replaying. It may already have saved the event. |

One event creates three logical deliveries. If audit succeeds on a second attempt, the history shows **one event, three deliveries and four attempts**. Other customers subscribed to the same event type receive nothing.

## Explore the design

- **Integrating a backend?** Follow [one publication](docs/workflow.md) from API key to receiver, then review the [receiver contract](docs/webhooks.md).
- **Reviewing reliability?** See [where transactions end](docs/architecture.md#transaction-boundaries), [how failures are classified](docs/reliability.md) and [which tests would prove recovery](docs/testing.md).
- **Exploring the console?** See [frontend architecture](docs/frontend.md) and [browser verification](web/README.md#verification).
- **Contributing?** Start with [the current checkout](docs/contributing.md), the [12-table schema](docs/database.md) and the [build sequence](docs/roadmap.md).

## Local development

The [current checkpoint](docs/progress.md) was verified in Linux on WSL with CPython 3.15.2, uv 0.14.0 and PostgreSQL 18.7. Install Git, [uv](https://docs.astral.sh/uv/getting-started/installation/), PostgreSQL server and client tools, Bash and OpenSSL. From a Linux checkout, run these commands before creating a local `.env`.

```bash
uv sync --locked
bash scripts/postgres.sh dev start
bash scripts/postgres.sh test start
uv run --locked pytest -q
uv run --locked uvicorn sluice.main:build_app --factory --host localhost --port 8000 --no-access-log
```

The [local setup](docs/contributing.md#local-postgresql) generates private settings for two loopback clusters. Development uses port 55432. Integration tests use only the separate test cluster on 55433. In another terminal, check both probes.

```bash
curl http://localhost:8000/health
curl http://localhost:8000/ready
```

[Liveness](http://localhost:8000/health) returns `{"status":"ok"}` while the process responds. [Readiness](http://localhost:8000/ready) returns `{"status":"ready"}` after a successful database query or 503 with a matching `request_id` when unavailable. Both probes return `X-Request-ID`. See [Swagger UI](http://localhost:8000/docs), [OpenAPI](http://localhost:8000/openapi.json), [settings](docs/contributing.md#application-settings) and [contributor checks](docs/contributing.md#verification). Stop Uvicorn with Ctrl+C and stop each cluster with `bash scripts/postgres.sh test stop` and `bash scripts/postgres.sh dev stop`.

### Sign in locally

Use the [existing Clerk development application](docs/authentication.md#local-browser-smoke-test) and apply the forward migration to the confirmed local development database. Start FastAPI as above or restart it after changing settings. In `web/` run `npm ci` and `npm run dev`. Visit [localhost:3000](http://localhost:3000), sign in, create a workspace and verify its owner role after refresh. Both environment files stay private.

### Verification

Run `uv run --locked pytest -q` at the root with the disposable PostgreSQL cluster running. In `web/` run `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` after installation. See [test isolation](docs/testing.md) and [frontend prerequisites](web/README.md). Authentication requires the development issuer and allowed origin in root `.env` and the matching Clerk keys in `web/.env.local`. Keep all real configuration untracked.

## Production preparation

The intended canonical origin is `https://sluice.site`. No hosted deployment has been verified. See the [release runbook](docs/deployment.md), [environment matrix](docs/production-environment.md) and [local Docker smoke test](docs/contributing.md#production-image). The backend image has no settings files and never migrates on startup. Keep hosted access gated on reviewed CI results, database permissions and a controlled receiver.

## Delivery boundary

Apply [revision `0002`](docs/contributing.md#prepare-development) and configure [webhook protection](docs/contributing.md#webhook-configuration) before using the [publication walkthrough](docs/workflow.md#publish-from-a-terminal). The backend commits events and logical deliveries before sending. The [local receiver test](docs/webhooks.md#local-receiver) exercises the full transport without external credentials. Owner replay is synchronous. Crashes can strand work. Durable scheduling and bounded retries remain future work. An HTTP acknowledgement tells us what the receiver returned. Only the receiver can confirm that its business operation completed.

The design excludes billing, strict ordering and exactly-once effects across external systems. See the [product requirements](docs/prd.md) for the scope of each milestone.
