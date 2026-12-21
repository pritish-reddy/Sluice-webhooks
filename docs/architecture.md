# System architecture

[Documentation](README.md) / **Engineering** · Local application and proposed delivery design

[Local application](#local-application) · [Components](#components) · [Transaction boundaries](#transaction-boundaries) · [Failure windows](#failure-windows) · [Worker transition](#worker-transition)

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

### HTTP request flow

The factory registers [request correlation, CORS and the error boundary](http-infrastructure.md#request-lifecycle) around routing. The server-generated ID follows each request into logs and response headers. Readiness failures include it in the problem body. Probes stay public and independent of tenant routes. The dashboard sends a bearer token on every API request. [Verification](authentication.md) precedes database checkout. Browser protection and CORS cannot replace server-side authorization.

### Database request flow

1. Startup validates settings and builds [one database owner](../src/sluice/db/engine.py) off the event loop so loading a CA bundle cannot block it. Each lifespan owns one async engine and session factory. The pool connects lazily. Invalid configuration fails startup. An unreachable database leaves the process able to serve `/health`.
2. `/ready` resolves the owner and runs `SELECT 1` under a single deadline including checkout, connection and execution. The connection context releases the slot. Driver or pool failures return a safe 503. Each probe tries again, so recovery needs no application restart.
3. For transactional work, the [session dependency](../src/sluice/db/dependencies.py) yields one session per request scope. Each parallel task needs its own session. Services own transactions and release connections before outbound I/O. Local user resolution commits before a workspace service starts its transaction. Creation commits the workspace and owner together. Each read scopes the SQL to current membership. Run [Alembic](contributing.md#database-migrations) separately. Startup and probes never modify the schema.

See the [pool budget and session policy](database.md#connection-management). The default maximum is ten connections per application process.

### Dashboard and hosting

[Next.js](../web/README.md) serves the public entry point and Clerk account pages. The proxy and protected server layout require a session for `/dashboard` and its descendants. The browser [client](../web/src/lib/api.ts) obtains a token per request without persisting it. The local API remains the authority for user resolution and tenant access.

The [web product](frontend.md) statically generates public guides, including a reviewed local OpenAPI snapshot. Authenticated pages resolve workspace membership before mounting scoped query clients. Secret reveals stay in transient dialog state. [ADR 005](decisions/0005-dashboard-publication.md) keeps publisher requests in the server environment.

**[Release target](deployment.md)** · Next.js on Vercel, FastAPI on Railway, Supabase PostgreSQL through async SQLAlchemy and Clerk. Local development stays on native WSL PostgreSQL. Before release, verify HTTPS origins, connection limits, database TLS, network latency and session handling across these services. AWS and SQS are deferred beyond the MVP. No hosted service has been verified.

The [release container](../Dockerfile) runs one non-root Uvicorn factory on Railway's port. The browser at `https://sluice.site` calls the actual Railway HTTPS origin. Production database connections select the private `sluice` schema. Only an isolated release operator owns migrations. The [CI workflow](../.github/workflows/verify.yml) verifies the backend, web and production image independently. Native provider integrations consume verified Git revisions.

## Components

**Implemented direct design.** [Publication](../src/sluice/webhooks/delivery.py) creates one durable obligation per selected destination and attempts delivery within the request. Independent worker coroutines share a bounded iterator and use separate sessions. The request releases each connection before network I/O. Moving execution to a worker later changes when a caller gets a response, while the event and delivery IDs retain their meaning.

```mermaid
flowchart TD
    UI["Next.js dashboard"] -->|"Clerk session"| API["Uvicorn and FastAPI"]
    Producer["Publisher backend"] -->|"API key"| API
    API --> Auth["Resolve actor and workspace"]
    Auth --> Pub["Publication service"]
    Pub -->|"Commit event and deliveries"| DB[("PostgreSQL")]
    Pub -->|"After commit"| Run["Delivery executor"]
    Run -->|"Start and finish attempts"| DB
    Run --> Sign["Sign and send with HTTPX"]
    Sign --> Receiver["Approved HTTPS receiver"]
```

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

```mermaid
sequenceDiagram
    participant P as Publisher
    participant A as Sluice
    participant D as PostgreSQL
    participant R as Receiver
    P->>A: Publish for HireStack
    A->>D: Check ownership, insert event and obligations
    D-->>A: Commit confirmed
    loop Each selected endpoint under a concurrency cap
        A->>D: Claim and commit attempt start
        A->>R: POST signed bytes
        alt Acknowledgement
            R-->>A: HTTP 2xx
        else Deadline exceeded
            Note over A,R: Receiver effect remains unknown
        end
        A->>D: Commit attempt result and delivery state
    end
    A-->>P: 201 with event ID and delivery count
```

The sequence shows the normal direct path. With zero matching endpoints, the event still commits and the loop has no iterations. If the publisher loses the response after commit, the event can already exist. See [idempotency](api.md#idempotency).

Use one engine and session factory per application process. Each task owns its session. Release connections before outbound waits. Bound total outbound concurrency across requests, constrain fan-out and set an overall deadline in addition to per-operation timeouts. Close HTTP resources and dispose the engine on shutdown.

## Failure windows

| Interruption | Durable evidence | Consequence |
| --- | --- | --- |
| Before acceptance commit | Neither event nor obligations | No send is permitted |
| Commit result lost | Commit may have succeeded | Resolve by stable publication key once supported |
| After commit, before attempt | Pending delivery | Direct version requires investigation |
| After attempt starts | Unfinished attempt | Transmission may or may not have reached the receiver |
| Receiver commits, response lost | Timeout or unfinished attempt | Reuse the delivery ID on recovery |
| Result commit succeeds | Independent recorded outcome | Acknowledged work stays closed |

## Worker transition

After the MVP, the proposed worker milestone adds outbox rows to the same transaction that accepts an event. A publisher relays committed work to SQS. A worker claims a delivery and calls the same executor. Queue messages carry references. PostgreSQL holds the authoritative lifecycle.

Duplicate queue messages, a crashed worker and a delayed completion require guarded claims and stale-attempt handling. Define those fields in a later migration before enabling recovery. The initial 12 tables alone cannot guarantee automatic dispatch after a crash.

[Delivery lifecycle](reliability.md) · [Database design](database.md) · [Benchmark comparison](benchmarks.md)
