# Implementation checkpoint

[Documentation](README.md) / [Day 01](roadmap.md#day-01-checklist) · **Day 02 direct backend and web product verified locally** · Deployment unverified

## Current state

- **Batch 05B** · [Marketing page](frontend.md#marketing-page) `b0999dc` on `feat/webhook-mvp` from `eec697b`. The public home page now follows a synthetic event through acceptance, delivery inspection and manual replay. The feature explorer adds Radix Tabs. Authentication, dashboard code, public guides and backend behavior are unchanged.
- **Batch 05** · [Frontend](frontend.md) on `feat/webhook-mvp` against backend `4501d78`. Public site and client `93d2e23`, console `469714f`, developer guides `80d3f5c` and browser review changes `edefea6`. Local read-only checks found both databases at `0002`. No development migration was required in this batch. Outbound destinations and encryption were unconfigured.
- **Batch 04** · [Direct API](api.md#direct-webhook-api), [schema `0002`](database.md#direct-webhook-tables), signed HTTPX transport, [manual replay](reliability.md#replay-rules) and [dashboard aggregates](api.md#history-and-overview). Development remained at `0001` during verification. Apply the [forward migration](contributing.md#prepare-development) before using the new API. Outbound access defaults to disabled.

- **Batch 02** · [Clerk verification and provisioning](authentication.md), [five dashboard operations](api.md#dashboard-routes), per-request membership checks and [Next.js](../web/README.md). Real Clerk browser verification passed locally. Revision `0001` is unchanged. The [hosting direction](architecture.md#dashboard-and-hosting) is planned.
- **06F** · Integrated the 06D database foundation (`e4bb395`) and 06E HTTP middleware (`37b5afa`). [Request IDs, CORS, logging and errors](http-infrastructure.md) cover both probes. Readiness checks database connectivity only.
- **06D** · [Alembic revision `0001`](../migrations/versions/0001_identity_and_workspace_foundation.py) creates users, external identities, workspaces and memberships. [Explicit migrations](contributing.md#database-migrations) reuse the application settings and database connection policy. [ADR 003](decisions/0003-optional-contact-email.md) allows an absent contact email. Provider namespaces must bind to distinct trusted issuers.
- **06C** · `cef6733` · [Start the local clusters](contributing.md#local-postgresql) and [run Uvicorn](contributing.md#run-the-api). PostgreSQL 18.7 runs natively under WSL. Development and test have separate data directories, credentials and loopback ports 55432 and 55433. Docker Desktop's Linux daemon was unavailable.
- [Central settings](contributing.md#database-settings) require a redacted `DATABASE_URL`. Production and remote hosts require verified TLS. Each [lifespan](architecture.md#database-request-flow) owns a lazy async SQLAlchemy engine and session factory. The [default pool](database.md#connection-management) allows ten connections per process. Services own transactions. Public `/ready` runs `SELECT 1` with a three-second deadline.
- **06B** · `18ca1e2` introduced the factory, immutable settings, lifespan and independent public `/health`. Production rejects debug and hides API docs. Both probes are [documented](api.md#routes).
- **06A** · `8a52c68` established the installable `src/sluice` package and locked tools. [Project metadata](../pyproject.toml) and [uv.lock](../uv.lock) retain Python 3.15 and `uv_build` 0.14. Batch 02 adds PyJWT with cryptography.

## Local evidence

Reproduce the [verification commands](contributing.md#verification) at the revision recorded by `git log -1 --format=%h -- docs/progress.md`. Tested with CPython 3.15.2 and uv 0.14.0 on Linux x86-64.

| Check | Result |
| --- | --- |
| Lock, sync, Ruff lint and format, strict mypy, pre-commit and Git whitespace | Passed |
| Batch 05B web | Locked npm install, ESLint, strict TypeScript, all 11 offline tests with zero skips, production build, repository hooks and Git whitespace checks passed. Public and synthetic console Chromium suites passed at six widths. The signed-out redirect reached a visible Clerk form. No fresh authenticated session, real outbound delivery or deployed check in this batch. |
| Batch 05B interactions | [Marketing checks](../web/tests/marketing.browser.mjs) passed with and without captures at 375, 390, 768, 1024, 1280, 1440 and 1920 px. Verified native scrolling, all six features, menu focus, copy, three outcomes, replay with stable ID, reset, FAQ, reduced motion and zero requests to the local API. A separate touch emulation at 390 px exercised navigation, feature tabs, replay and timeout. Ten linked guide URLs returned 200. |
| Batch 05B visual review | Compared local before and after captures outside Git. First pass refined diagram labels, timing details and mobile code size. Second pass corrected fragment focus and mobile spacing. Follow-up checks fixed FAQ overflow and a cropped dashboard frame after centering a delivery. At 125% and 150% Chromium tab zoom the page fit 1280 and 1067 CSS px respectively without horizontal scrolling. |
| Batch 05 web | Locked npm install, ESLint, strict types, 11 offline tests with zero skips and Next production build passed. No Clerk server secret found in static assets. Regeneration matched all 29 OpenAPI operations. All 19 public sitemap URLs returned 200. |
| Batch 05 browser | Chromium public and isolated console suites passed across 375, 390, 768, 1024, 1440 and 1920 px. Reviewed temporary captures of the live ribbon, menus, guides, Clerk forms, tables, charts, dialogs, empty and error states. Updated the mobile article picker, table layout and chart labels. Clipboard action passed. Console data and identities in automation were synthetic. |
| Batch 05 interactive | Operator confirmed real Clerk sign-in, workspace access, Overview, Applications, theme switch and dashboard protection after sign-out. This check preceded the final responsive refinements. No live approved HTTPS transmission or replay was tested. |
| Batch 05 backend | Lock, sync, Ruff, strict mypy and all 227 tests passed, zero skips. Disposable Alembic check clean. Local preflights passed for GET, POST and PATCH. Four anonymous reads returned correlated 401 responses. |
| Batch 04 backend | 227 passed, zero skipped. 191 outside integration and 36 PostgreSQL tests. Combined coverage 97%. Repeated 19 identity, workspace, direct and receiver tests successfully |
| Batch 04 persistence | Isolated upgrade, reversal and reapplication passed. Disposable database at `0002` head with no drift, residual test schemas or clients |
| Batch 04 acceptance | P04–P08 and P11 verified. Real loopback HTTP, signed SQLite inbox, one-slot commit visibility, forced rollback, bounded concurrency, cancellation and replay exclusion. HTTPS pinning tested with controlled DNS and transport. Live public TLS unverified |
| Batch 04 frontend regression | Clean installation from tracked sources, lint, strict typing, four client tests and production build passed without private settings |
| Day 01 final checks | Reviewed `fdd585f` and corrected dashboard errors in `f752b54`. Python checks passed with 202 tests, including 29 PostgreSQL tests and zero skips. Repeated 12 provisioning and workspace cases. Combined coverage 99%. Both local databases at `0001`, disposable schema comparison clean, zero residual test schemas and clients |
| Day 01 frontend | Clean npm install, lint, strict typecheck, four offline tests and production build passed. Configured build also passed. Server secret absent from generated static assets |
| Real development session | Browser operator confirmed dashboard redirect, Clerk sign-in, profile resolution, owner workspace after refresh, access denied after sign-out and the same local UUID on repeat sign-in. API logged profile and list 200, create 201, then profile and list 200. Read-only development inspection found one user, one linked identity, one workspace and one owner, zero duplicate identity pairs or orphans |
| Batch 02 backend | 202 passed, zero skipped. 173 outside integration and 29 PostgreSQL tests. 99% statement and branch coverage combined. All 12 identity and workspace integration tests passed again |
| Batch 02 persistence | Migration cycle from empty isolated schema, `0001` at head, no drift. Zero test schemas or other clients after the run. Separately confirmed an empty local development schema, applied only the forward migration and verified committed revision `0001` |
| Batch 02 web | Node 26.15.1 and npm 12.2.3. Clean install, lint, TypeScript, three offline client tests and Next.js production build passed. ESLint 9 satisfies the Next plugin peer ranges but npm marks that major unsupported. Server secret absent from generated static assets |
| Batch 02 local checks | Configured public JWKS fetched successfully. Dashboard redirected to sign-in. Health, readiness and creation preflight returned 200. Unauthenticated profile and workspace reads returned 401 with CORS and correlation. Signed-in evidence collected during final verification |
| [06F combined suite](testing.md#local-tests) | 138 passed, zero skipped. 121 outside integration and 17 PostgreSQL tests. Integration passed repeatedly. 99% coverage, all 401 statements covered, one partial branch in `Settings.protect_database_url` |
| 06F migrations | Isolated schema from empty through `0001`, base and `0001` again. Current revision matched head. No drift detected |
| [06F live drill](operations.md#local-database-outage) | One Uvicorn process, 14 unique IDs. Docs, OpenAPI, 404, 405 and both preflight paths verified. Health stayed 200. Readiness returned 200, correlated 503 with CORS, then 200 twice. Zero clients after shutdown |
| [06D automated tests](testing.md#postgresql-integration) | 67 passed, including 17 PostgreSQL tests. The integration suite passed twice consecutively. 99% coverage, 201 statements covered, one partial branch |
| [06D migration cycle](contributing.md#database-migrations) | Empty `sluice_test` → `0001` → base → `0001`. Inspected four application tables plus `alembic_version`. `heads` and `current` agreed. `alembic check` reported no drift. Development remained unmigrated |
| 06D live outage after migration | One Uvicorn process. Health stayed 200. Readiness returned 200, 503 in 44.187 ms, then 200 twice. The test database retained revision `0001` |
| [06C automated tests](testing.md#postgresql-integration) | 60 passed, including 10 real PostgreSQL tests. 99% coverage, 148 statements covered, one partial branch |
| [06C live outage drill](operations.md#local-database-outage) | Same API process. Health stayed 200. Readiness returned 200, 503 in 1.612 ms, then 200. A separate query succeeded after restoration |
| 06C local TLS | PostgreSQL negotiated TLS 1.3 with a temporary trusted CA. Untrusted CA rejected. No RDS test |

## Day 01 acceptance

| Area | Evidence | Result |
| --- | --- | --- |
| Requirements, architecture and API | [P01–P03](testing.md#verification-matrix), [ADR 004](decisions/0004-managed-mvp.md), OpenAPI regression tests | Accepted locally |
| Repository and tooling | Independent locks, reviewed local commits, lint, types, hooks and whitespace checks | Passed |
| FastAPI and HTTP | Factory isolation, probes, correlation, CORS, errors and cancellation tests | Passed |
| Schema and sessions | Disposable migration cycle, drift check, pooling and rollback tests | Passed |
| Authentication and web | [Browser workflow](authentication.md#local-browser-smoke-test), synthetic verifier cases and client tests | Passed locally |
| Provisioning and tenancy | Independent contending connections, atomic ownership, scoped pages, role denial and revocation on reused connections | Passed |

## Next task

**Day 03 release preparation.** Configure a controlled public HTTPS receiver and private API encryption material, verify signed delivery and reconciled replay, then follow the [managed hosting and CI plan](deployment.md). Deployment, automatic retries and durable recovery remain unverified or deferred.
