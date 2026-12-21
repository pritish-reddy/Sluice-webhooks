# System architecture

[Documentation](README.md) / **Engineering** · Direct delivery MVP

[Local application](#local-application) · [Components](#components) · [Transaction boundaries](#transaction-boundaries) · [Failure windows](#failure-windows) · [Worker transition](#worker-transition)

## Architecture diagrams

Follow one `document.completed` publication from the caller’s credentials to the receiver inbox. Each view links to the contract and its source.

| View | Engineering question | Implementation |
| --- | --- | --- |
| [01 · System](#components) | Who calls the service and where does state live? | [Factory](../src/sluice/app.py) |
| [02 · Database](database.md#relationships) | Which relationships prevent cross-application links? | [Migrations](../migrations/versions/) |
| [03 · Lifecycle](#transaction-boundaries) | What commits before each network call? | [Dispatch](../src/sluice/webhooks/delivery.py) |
| [04 · Authentication](authentication.md#trust-and-rotation) | How does a verified session resolve to one local user? | [Identity service](../src/sluice/identity/service.py) |
| [05 · Tenancy](security.md#human-and-machine-access) | How is the caller’s workspace established? | [Membership](../src/sluice/workspaces/authorization.py) and [keys](../src/sluice/webhooks/credentials.py) |
| [06 · Signing](webhooks.md#verification-sequence) | Which exact bytes must the receiver verify? | [Transport](../src/sluice/webhooks/transport.py) |
| [07 · Replay](reliability.md#delivery-state) | Which failures can an owner replay? | [Replay](../src/sluice/webhooks/delivery.py) |
| [08 · Deployment](deployment.md) | Which services hold credentials or terminate TLS? | [Container](../Dockerfile) and [web settings](../web/src/lib/site.ts) |
| [09 · CI and release](testing.md#continuous-integration) | Which checks precede promotion? | [Verify](../.github/workflows/verify.yml) |

The [SVG sources](assets/diagrams/) use the [Sluice wordmark](../web/public/brand/) and embedded technology marks from [Simple Icons 16.41.0](https://github.com/simple-icons/simple-icons/tree/16.41.0). Each diagram has a title, text description and visible labels. The icon collection publishes its [CC0 license](https://github.com/simple-icons/simple-icons/blob/16.41.0/LICENSE.md). Brand marks identify the tools used in the project.

## Local application

The [local launch command](contributing.md#run-the-api) starts one FastAPI application per Uvicorn factory call. Importing the modules opens no database or network connections.

| Module under `src/sluice/` | Current responsibility |
| --- | --- |
| [main.py](../src/sluice/main.py) | `build_app()` opts into the optional working-directory `.env` and passes validated settings to the factory. |
| [core/config.py](../src/sluice/core/config.py) | `Settings` validates the [application settings](contributing.md#application-settings) and freezes each instance. |
| [app.py](../src/sluice/app.py) | `create_app(settings)` configures metadata, debug mode, documentation and the lifespan, then includes probes and versioned identity, workspace and webhook routers. Without an argument it reads process settings and defaults. |
| [core/lifespan.py](../src/sluice/core/lifespan.py) | Publishes settings, an outbound policy with shared concurrency slots, the configured Clerk verifier and one database owner on `app.state` at startup. `Depends(get_settings)` resolves the settings and `Depends(get_database)` resolves the database owner. A `finally` block removes the bindings and awaits engine disposal on normal or exceptional exit. |
| [health/router.py](../src/sluice/health/router.py) | Serves [process liveness](api.md#process-liveness) independently of the [database probe](api.md#database-readiness). Probes stay outside the version prefix. |
| [identity](../src/sluice/identity/) | Verifies Clerk sessions, provisions or resolves local users and serves the nullable public profile. |
| [workspaces](../src/sluice/workspaces/) | Owns workspace and owner creation, membership checks and scoped cursor pagination. |
| [webhooks](../src/sluice/webhooks/) | Scopes keys and destinations, persists events, signs deliveries and records attempt history. |

### HTTP request flow

The factory registers [request correlation, CORS and the error boundary](http-infrastructure.md#request-lifecycle) around routing. The server-generated ID follows each request into logs and response headers. Readiness failures include it in the problem body. Probes stay public and independent of tenant routes. The dashboard sends a bearer token on every API request. [Verification](authentication.md) precedes database checkout. Browser protection and CORS cannot replace server-side authorization.

### Database request flow

1. Startup validates settings and builds [one database owner](../src/sluice/db/engine.py) off the event loop so loading a CA bundle cannot block it. Each lifespan owns one async engine and session factory. The pool connects lazily. Invalid configuration fails startup. An unreachable database leaves the process able to serve `/health`.
2. `/ready` resolves the owner and runs `SELECT 1` under a single deadline including checkout, connection and execution. The connection context releases the slot. Driver or pool failures return a safe 503. Each probe tries again, so recovery needs no application restart.
3. For transactional work, the [session dependency](../src/sluice/db/dependencies.py) yields one session per request scope. Each parallel task needs its own session. Services own transactions and release connections before outbound I/O. Local user resolution commits before a workspace service starts its transaction. Creation commits the workspace and owner together. Each read scopes the SQL to current membership. Run [Alembic](contributing.md#database-migrations) separately. Startup and probes never modify the schema.

See the [pool budget and session policy](database.md#connection-management). The default maximum is ten connections per application process.

### Dashboard and hosting

[Next.js](../web/README.md) serves the public entry point and Clerk account pages. The proxy and protected server layout require a session for `/dashboard` and its descendants. The browser [client](../web/src/lib/api.ts) obtains a token per request without persisting it. FastAPI remains the authority for user resolution and tenant access.

The [web product](frontend.md) statically generates public guides, including a reviewed local OpenAPI snapshot. Authenticated pages resolve workspace membership before mounting scoped query clients. Secret reveals stay in transient dialog state. [ADR 005](decisions/0005-dashboard-publication.md) keeps publisher requests in the server environment.

**[Hosted environment](deployment.md)** · The operator reports Next.js on Vercel, FastAPI on Railway, Supabase PostgreSQL and Clerk. Cloudflare serves DNS for [sluice.site](https://sluice.site). Local development uses isolated native PostgreSQL clusters. See the [release record](operations.md#release-evidence) for the distinction between CI and deployment evidence.

The [release container](../Dockerfile) runs one non-root Uvicorn factory on Railway's port. The browser at `https://sluice.site` calls the actual Railway HTTPS origin. Production database connections select the private `sluice` schema. Only an isolated release operator owns migrations. The [CI workflow](../.github/workflows/verify.yml) verifies the backend, web and production image independently. Native provider integrations consume verified Git revisions.

## Components

**Implemented direct design.** [Publication](../src/sluice/webhooks/delivery.py) creates one durable obligation per selected destination and attempts delivery within the request. Independent worker coroutines share a bounded iterator and use separate sessions. The request releases each connection before network I/O. Moving execution to a worker later changes when a caller gets a response, while the event and delivery IDs retain their meaning.

![Console sessions and publisher keys enter FastAPI. It commits to PostgreSQL and sends signed requests to approved receivers.](assets/diagrams/system-architecture.svg)

| Boundary | Owns | Avoid |
| --- | --- | --- |
| API | Request validation, credential selection, problem responses | Routing decisions hidden in handlers |
| Identity and workspaces | Verified actor, current membership and role | Trusting a workspace ID from user input |
| Applications and endpoints | Recipient selection, subscriptions and destination policy | Searching all recipients by event type alone |
| Publication | Event creation and matching delivery set | HTTP inside its transaction |
| Execution | Claim, attempt number, outcome and recovery eligibility | Sharing an async session across tasks |
| Transport | Serialized bytes, signature, deadline and bounded response handling | Cross-recipient cookies and redirects |

The repository already uses a root Python project with `src/sluice`. The design keeps related features in the same process and uses a single PostgreSQL database. See [ADR 001](decisions/0001-direct-delivery.md).

## Transaction boundaries

![Match enabled subscriptions, commit the event and deliveries, commit the attempt, send outside the transaction and save the outcome.](assets/diagrams/webhook-lifecycle.svg)

The sequence shows the normal direct path. With zero matching endpoints, the event still commits and the loop has no iterations. If the publisher loses the response after commit, the event can already exist. See [idempotency](api.md#idempotency).

Each application lifespan owns one engine and session factory. Each task owns its session. Release connections before outbound waits. Bound total outbound concurrency across requests, constrain fan-out and set an overall deadline in addition to per-operation timeouts. Close HTTP resources and dispose the engine on shutdown.

## Failure windows

| Interruption | Durable evidence | Consequence |
| --- | --- | --- |
| Before acceptance commit | Neither event nor obligations | No send is permitted |
| Commit result lost | Commit may have succeeded | Reconcile against application history before submitting another event |
| After commit, before attempt | Pending delivery | Direct version requires investigation |
| After attempt starts | Unfinished attempt | Transmission may or may not have reached the receiver |
| Receiver commits, response lost | Timeout or unfinished attempt | Reuse the delivery ID on recovery |
| Result commit succeeds | Independent recorded outcome | Acknowledged work stays closed |

## Worker transition

After the MVP, the proposed worker milestone adds outbox rows to the same transaction that accepts an event. A publisher relays committed work to SQS. A worker claims a delivery and calls the same executor. Queue messages carry references. PostgreSQL holds the authoritative lifecycle.

Duplicate queue messages, a crashed worker and a delayed completion require guarded claims and stale-attempt handling. Define those fields in a later migration before enabling recovery. The initial 12 tables alone cannot guarantee automatic dispatch after a crash.

[Delivery lifecycle](reliability.md) · [Database design](database.md) · [Benchmark comparison](benchmarks.md)

## Technology choices

I kept the first version in one FastAPI process so request validation, tenant checks, data writes and delivery could be traced together. PostgreSQL gives the event and destination rows one commit boundary and enforces foreign keys. A queue is a useful next step when the publisher needs a faster response or a worker must recover unfinished work. It adds a separate failure boundary between the database and the queue, which is why the [outbox design](#worker-transition) saves the work in the database first.

Clerk manages sign-in and token issuance. FastAPI still needs the current database membership to authorize calls. I used Next.js for the dashboard and public guides so the typed client and API examples could live together. A separate static docs site would also work, but would need its own navigation and API reference refresh process. See the [architecture decisions](decisions/README.md) for the alternatives and exit criteria.
