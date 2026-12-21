# Working on Sluice

Use a single Codex workflow across both packages. Start from the checkout and the requested milestone. Read the [implementation checkpoint](docs/progress.md) and use [the docs index](docs/README.md) to find the relevant engineering specifications.

## Before editing

1. Inspect the working tree, package metadata, relevant migrations and tests. Preserve unrelated changes. Work from the Git root, which already contains `pyproject.toml`. Do not initialize a second Python project.
2. Identify the acceptance case in the [PRD](docs/prd.md) and [verification matrix](docs/testing.md). Check [the roadmap](docs/roadmap.md) for features deliberately deferred.
3. For Python work, read the [backend guide](src/sluice/AGENTS.md). For public behavior, check [API](docs/api.md), [HTTP infrastructure](docs/http-infrastructure.md), [webhooks](docs/webhooks.md) and [security](docs/security.md). Flag material conflicts with the requested behavior before changing a contract.
4. For Next.js work, read [the frontend guide](web/AGENTS.md). Use npm in `web/` and uv at the root. Keep the existing Git repository and separate lockfiles. Preserve the developer's private Clerk configuration. Follow the [frontend boundaries](docs/frontend.md) and keep raw design studies and browser captures outside production assets.
5. Keep a docs-only request confined to Markdown. Place human engineering references under `docs/`. Keep repository entry points and path-specific agent instructions where their tools discover them.

## Invariants to preserve

- Resolve workspace permissions from verified identity or a verified workspace credential. Select the recipient application inside that workspace. Check ownership on reads, writes, joins and lists.
- The [schema](docs/database.md) uses internal BIGINT keys and public UUIDs. Never expose internal row IDs. The direct API has no publisher idempotency. Future deduplication is scoped to workspace and application.
- Persist event and delivery intent together. Commit before outbound I/O. Keep logical delivery identity across retries. A timeout leaves the remote effect unknown.
- FastAPI owns business authorization. Keep database access server-side and Supabase limited to PostgreSQL. Preserve immutable signed bytes and destination snapshots during manual replay. The first release sends directly to approved destinations. Defer SQS, workers and Redis until their milestones. A roadmap entry is not evidence of an implemented feature.
- Use synthetic data. Exclude tokens, real webhook secrets, private payloads and local configuration from logs, examples, commits and review summaries.

## Release boundaries

Keep the root [Dockerfile](Dockerfile) and [build allowlist](.dockerignore) free of configuration files and credentials. Run [isolated image verification](docs/contributing.md#production-image) for runtime changes. Preserve the disposable database guards and production schema check. Update the [operator matrix](docs/production-environment.md) with any settings change. Keep application startup independent from migrations and hosted promotion separate from CI.

## Finishing a change

Prefer a small reviewable diff. Use `uv sync --locked` and run the relevant [contributor checks](docs/contributing.md#verification) from the root. Commit dependency changes with `uv.lock`. Refresh the [checkpoint](docs/progress.md) when a milestone changes the verified state. For a behavior change, exercise the failure path and update its contract. Record consequential decisions in [the decision log](docs/decisions/README.md).

Report changed files, actual check results, skipped checks and the next step. Keep test doubles, real Clerk validation, local tests and deployed smoke tests distinct. Report blockers without weakening verification.
