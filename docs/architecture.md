# System architecture

[Documentation](README.md) / **Engineering** · Proposed baseline

An API request creates a durable obligation to contact each selected destination. The first version executes those obligations inside the request. Moving execution to a worker later changes when a caller gets a response, while the event and delivery IDs retain their meaning.

[Components](#components) · [Transaction boundaries](#transaction-boundaries) · [Failure windows](#failure-windows) · [Worker transition](#worker-transition)

## Components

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

The worker milestone adds outbox rows to the same transaction that accepts an event. A publisher relays committed work to SQS. A worker claims a delivery and calls the same executor. Queue messages carry references. PostgreSQL holds the authoritative lifecycle.

Duplicate queue messages, a crashed worker and a delayed completion require guarded claims and stale-attempt handling. Define those fields in a later migration before enabling recovery. The initial 12 tables alone cannot guarantee automatic dispatch after a crash.

[Delivery lifecycle](reliability.md) · [Database design](database.md) · [Benchmark comparison](benchmarks.md)
