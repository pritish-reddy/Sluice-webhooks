# Engineering verification

[Documentation](README.md) / [Release evidence](operations.md#release-evidence) / [Contributor checks](contributing.md#verification)

## Production cleanup

[PR #3](https://github.com/pritish-reddy/Sluice-webhooks/pull/3) tested [`d49f5bd83edbe85917f453d34f8e6c61c2b3103d`](https://github.com/pritish-reddy/Sluice-webhooks/commit/d49f5bd83edbe85917f453d34f8e6c61c2b3103d). The merge commit on `main` is `9bc01d4`. The database revision is Alembic `0002`.

### Local PostgreSQL results

| Disposable server | Unit | API | Integration | Passed | Skipped | Combined coverage |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| PostgreSQL 17.12 | 140 | 57 | 38 | **235** | 0 | **97.22%** |
| PostgreSQL 18.7 | 140 | 57 | 38 | **235** | 0 | **97.27%** |

These are two executions of the same suite. Both cleared the 97% threshold. Each run started from an empty disposable database, reached `0002` and passed `alembic check`. The [schema test](../tests/integration/test_foundation.py) reversed to base and reapplied both migrations inside an isolated schema. The runner found no leftover test schemas or client sessions.

### Hosted checks

All four jobs in [Verify run 50813701976](https://github.com/pritish-reddy/Sluice-webhooks/actions/runs/50813701976) passed. The links below identify the hosted jobs. The percentages above come from the local runs.

| Job | What it exercises |
| --- | --- |
| [PostgreSQL 17.12](https://github.com/pritish-reddy/Sluice-webhooks/actions/runs/50813701976/job/156818105395) and [PostgreSQL 18.7](https://github.com/pritish-reddy/Sluice-webhooks/actions/runs/50813701976/job/156818105869) | Locked dependencies, Ruff, strict mypy, hooks, migrations, pytest and package build |
| [Production image](https://github.com/pritish-reddy/Sluice-webhooks/actions/runs/50813701976/job/156818105937) | Non-root UID 10001, dynamic port, TLS and hostname checks, role separation, liveness, readiness and SIGTERM on both database versions |
| [Frontend and Chromium](https://github.com/pritish-reddy/Sluice-webhooks/actions/runs/50813701976/job/156818105977) | Locked npm install, lint, types, 13 tests, production build, synthetic console, anonymous public routes and interactive marketing |

### What changed under test

- A [startup failure](../tests/api/test_app.py) during verifier construction leaves no partial app state. [Log tests](../tests/api/test_http_infrastructure.py) preserve the generated request ID while excluding unrelated context.
- The [history regression](../web/tests/console.browser.mjs) checks Open, Apply filters and Reset on both Events and Deliveries at 320, 375, 390, 768, 1024, 1280, 1440 and 1920 px. It measures text lines and bounds. An additional local pass covered 24 widths, invalid input, empty results and reset.
- Browser automation uses a synthetic session for the console. Production sign-in, live receiver effects, restore time and sustained throughput require independent evidence.

### Reproduce the matrix

Use a fresh checkout of the tested revision with Docker, uv, Python 3.15.2 and a free loopback port 55433. Keep all private settings out of this checkout. The [guarded runner](../scripts/ci-postgres.sh) refuses existing configuration. Run the two versions sequentially.

```bash
uv sync --locked
bash scripts/ci-postgres.sh 17.12
bash scripts/ci-postgres.sh 18.7
```

Use the [image checks](contributing.md#production-image) and [web checks](../web/README.md#verification) to reproduce the other jobs.

## Local tests

[Start the test cluster](contributing.md#local-postgresql) and run `uv run --locked pytest -q`. Use `uv run --locked pytest -q -m "not integration"` for checks without PostgreSQL. The [test environment fixture](../tests/conftest.py) clears inherited application and database settings and supplies a synthetic target. Dotenv tests use temporary directories.

- The [package test](../tests/unit/test_package.py) checks installation. [Settings](../tests/unit/test_settings.py) and [database configuration](../tests/unit/test_database_settings.py) tests exercise precedence, validation, redaction, encoded credentials, bounded limits, production debug rejection and TLS.
- [Application tests](../tests/api/test_app.py) enter the registered lifespan around HTTPX ASGI requests. They check independent instances, cleanup, documentation and both public probe contracts. [Failure tests](../tests/api/test_readiness.py) use a refused loopback connection and a stalled TCP handshake. Neither simulates successful PostgreSQL queries.
- [HTTP regression tests](../tests/api/test_http_infrastructure.py) cover concurrent request IDs, application log correlation, safe error diagnostics, failed log sinks, propagation, successful and interrupted streams, positive and negative preflight and ASGI lifespan. The cancellation test observes the request task after middleware unwinds, then verifies that its parent's context was unaffected. [Origin tests](../tests/unit/test_http_settings.py) cover defaults, explicit empty lists and validation.

## Continuous integration

![Two PostgreSQL versions, frontend Chromium and a production image run as four jobs. Migration and deployment remain separate release operations.](assets/diagrams/ci-cd-pipeline.svg)

[Verify](../.github/workflows/verify.yml) runs on pull requests to `main`, pushes to `main` or `feat/webhook-mvp` and manual dispatch. Three job definitions use read-only checkout with pinned actions. The backend builds the package, checks migrations and runs the full suite on separate PostgreSQL 17.12 and 18.7 services. The [pinned images](../scripts/postgres-image.sh) are checked against the running server version and each starts with an empty public schema. The [runner](../scripts/ci-postgres.sh) verifies the database, login and server port before migration, requires all three suites, rejects skipped cases and requires 97% combined coverage. Reversal stays inside the existing rolled-back schemas.

The web job runs [browser checks](../web/README.md#verification) in a clean checkout without Clerk keys. Protected routes redirect to the unavailable sign-in state. The console tests supply synthetic adapters inside the test bundle only. The independent [image check](contributing.md#production-image) uses a fresh TLS PostgreSQL container for each version and verifies that simulated API roles cannot read application tables. Local rehearsals and hosted CI results are separate evidence.

## Direct delivery checks

Run `uv run --locked pytest -q tests/unit/test_destination.py tests/integration/test_direct.py tests/integration/test_receiver.py`. [Routing tests](../tests/integration/test_direct.py) use the independent committed-schema fixture with controlled transports. A one-slot pool allows the receiver double to read committed deliveries during dispatch. Additional cases cover expiration, revocation, composite ownership, a failed second insert, cancellation, filtering, rotation, fan-out, overview and concurrent replay. [Transport tests](../tests/unit/test_destination.py) inspect the pinned address and TLS name and simulate DNS changes. [Receiver verification](webhooks.md#local-receiver) uses a real HTTP listener. Public HTTPS and deployed network controls remain unverified.

## Frontend checks

Run [the npm checks](../web/README.md#verification) in `web/`. Client tests substitute the token getter and intercept fetch. Check the [Day 01 results](progress.md#local-evidence). Record the [real browser workflow](authentication.md#local-browser-smoke-test) separately with status codes only. No secrets, response dumps or network captures belong in test evidence.

After a production build run `npm run test:console` in `web/` for the isolated browser fixture. It exercises scope changes during delayed requests, member denials, onboarding, paged tables, secret closure, failures and themes. The API failure case intentionally returns one 503. Run `npm run test:public` against the local production server for navigation, animation, guides and signed-out redirects. Run `npm run test:marketing` on the same server for synthetic delivery, publishing and replay interactions at seven widths. Follow the [visual review matrix](frontend.md#browser-review). Keep real sign-in and controlled receiver checks separate.

## PostgreSQL integration

```bash
bash scripts/postgres.sh test start
uv run --locked pytest -q -m integration
```

The [integration fixture](../tests/integration/conftest.py) reads only `.env.test` for database credentials. It requires test mode, `127.0.0.1:55433` and the dedicated test database and role. A missing file skips integration tests. An invalid target or unavailable configured database fails verification. Never point it at development, production or a shared database.

- [Session tests](../tests/integration/test_database.py) run real sequential and concurrent queries, explicit transaction and rollback checks on a temporary table, pool exhaustion, query failure, command timeout and cancellation. A one-slot pool exposes leaks.
- [Probe tests](../tests/integration/test_probes.py) check lazy acquisition, repeated readiness, deadline expiry while the single slot is occupied, recovery, correlated 503 responses with CORS, dependency cleanup after request cancellation and engine disposal on normal and exceptional shutdown.
- [Foundation tests](../tests/integration/test_foundation.py) recheck the connected database, role and port, then create a unique schema and limit the transaction's search path to it. Alembic shares that connection. Session commits release savepoints and the outer rollback discards rows, DDL and revision history.
- The migration test starts empty, upgrades to `0001`, inspects keys, identities, the role check and reverse membership index, upgrades to `0002`, verifies all 12 tables, reverses through `0001` to base, reapplies and runs `alembic check`. [CLI verification](contributing.md#database-migrations) also covers a fresh disposable database.
- PostgreSQL generates IDs, UUIDs and timestamps. Tests check explicit modification times, optional and shared email, issuer-scoped subjects, and independent roles for one user in two workspaces. They verify SQLSTATE and constraint names for duplicate keys, invalid foreign keys and an invalid role. The failed membership rolls back its workspace.
- The [portal fixture](../tests/integration/conftest.py) commits a migrated random schema on the verified test target. Its dedicated app pool pins each independent connection to that schema. It disposes the app before dropping only that schema. [Identity](../tests/integration/test_identity.py) and [workspace](../tests/integration/test_workspaces.py) races wait for two distinct PostgreSQL backends blocked on the same table before releasing the observer lock. The tests assert committed row counts, rollback and caller visibility.
- Repeat the contention, role, pagination and one-slot isolation checks with `uv run --locked pytest -q tests/integration/test_identity.py tests/integration/test_workspaces.py`. The [verifier suite](../tests/unit/test_verifier.py) exercises signed synthetic JWTs and controlled JWKS responses. Run the [real browser check](authentication.md#local-browser-smoke-test) separately.
- For a separate socket-level check, follow the [controlled outage drill](operations.md#local-database-outage). The automated suite never stops a database. Run the integration subset twice and confirm no skips, open test clients or leftover test schemas. Local TLS verification used a temporary trusted CA and a negative untrusted-CA check. Supabase and deployed behavior remain unverified.

pytest discovers tests under `tests/` using importlib mode. Unknown markers and configuration keys are errors. pytest-asyncio automatically runs async tests and fixtures with function-scoped event loops by default.

| Directory | Marker | Scope |
| --- | --- | --- |
| `tests/unit/` | `unit` | Package installation and configuration |
| `tests/integration/` | `integration` | Real PostgreSQL, migrations, constraints, sessions, pooling and probes |
| `tests/api/` | `api` | Application lifecycle, probes, HTTP middleware, errors and OpenAPI |
| `tests/e2e/` | `e2e` | Pending workflows across running components |

Create each directory with its first test. Run `uv run --locked pytest --cov=sluice --cov-report=term-missing` to see statement and branch coverage with missing lines. There is no minimum threshold.

## Test environment

**Direct path verified locally.** The receiver-commit timeout drill remains a proposal. The foundation list distinguishes local checks from future service tests. Store sanitized evidence with the revision under test. A mocked identity can verify authorization logic. It cannot establish that a deployed Clerk instance works.

Use an isolated PostgreSQL database, two users, two workspaces and two applications in the first workspace. Subscribe both applications to `document.completed`. Give HireStack three controlled receivers and the second application one receiver that records any unexpected traffic. Reset state between cases. Never target a live customer URL.

## Verification matrix

| PRD | Stimulus | Observable assertion |
| --- | --- | --- |
| P01 | Two simultaneous first requests for the same verified identity | One identity and one linked user, zero orphan users |
| P02 | Fail the first owner insert | Neither workspace nor membership persists |
| P03 | Revoke membership, then alternate users on a reused pool, request the other workspace and list members | 404 on foreign details, no foreign rows or counts, no mutation |
| P04 | List credentials, revoke a key, attempt publication | List contains no secret. Revoked requests create zero events. |
| P05 | Publish to HireStack, then disable all matches and publish again | Three deliveries then zero. Second application receives no calls. |
| P06 | Fail the third delivery insert | Zero event rows, delivery rows and outbound requests for that publication |
| P07 | Return 204, 503 and timeout | Three independent histories, timeout has no invented status |
| P08 | Change a byte in the received body | Receiver rejects the request with zero business effects |
| P09 | Kill worker after claim, then restart recovery | Work is reconciled. Stale completion cannot overwrite a newer result. |
| P10 | Send ten equivalent requests concurrently, then a changed payload with the same key | One event and one set of deliveries. Conflict returns 409. Another recipient can use the same key. |
| P11 | Request replay as a member, then twice concurrently as owner | Member denied. One eligible claim. Prior attempts preserved. |
| P12 | Restore a backup into an empty environment | Compare counts and IDs, check readiness and keep outbound sends disabled during inspection |

## Receiver commits before timeout

1. Configure the owned receiver to atomically record the delivery ID and one business effect.
2. Delay its first response beyond the sender’s deadline. Prove the receiver commit happened first using a test barrier.
3. Record the sender timeout, then allow an eligible retry with the same delivery ID.
4. The receiver recognizes the committed ID and returns 204 without repeating the effect.
5. Assert **one event, one delivery, two attempts and one business effect**. Preserve the attempt timeline, delivery UUID and receiver count.

In the direct baseline, stop after step 2 and record the absence of automatic recovery. Repeat the complete experiment after retries exist.

## Foundation checks

- The [local migration cycle](progress.md#local-evidence) passed on an empty test database. Repeat it for each revision and inspect the generated constraints.
- [Local liveness and readiness](operations.md#local-database-outage) passed the outage drill before and after the foundation migration. Repeat in deployment.
- Reject missing, expired, invalidly signed and wrong-issuer tokens. Verify one valid real Clerk session independently.
- Request cancellation and exception cleanup passed locally. Repeat for new transaction boundaries.
- Test sign-in races on independent connections, including a losing insert and a winner that rolls back. Verify the first owner and serialize concurrent last-owner changes. Test unauthorized access to both member and owner operations. A successful response must contain only permitted fields.

[Requirements](prd.md#acceptance-criteria) · [Commands](contributing.md#verification) · [Performance](benchmarks.md)
