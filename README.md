# Sluice

**Outbound webhooks for SaaS teams.** Publish a business event once, route it to the right customer and see what happened at each destination.

[Documentation](docs/README.md) · [API preview](docs/api.md) · [Architecture](docs/architecture.md) · [Contributing](docs/contributing.md)

> **Design preview** — The installable Python package and development tools are ready for local checks. The HTTP service, delivery engine and hosted demo are pending. All examples below are illustrative.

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
- **Contributing?** Start with [the current checkout](docs/contributing.md), the [12-table schema](docs/database.md) and the [build sequence](docs/roadmap.md).

## Local development

Use Git, [uv](https://docs.astral.sh/uv/getting-started/installation/) and Python 3.15. The [tooling checkpoint](docs/progress.md) was verified on Linux with uv 0.14.0 and CPython 3.15.2. From the repository root, let uv provision the pinned interpreter and create `.venv` with the locked dependencies.

```bash
uv sync --locked
uv run --locked pytest -q
```

The smoke test imports `sluice` and checks its installed version. It needs no credentials or external services. See the [contributor guide](docs/contributing.md#verification) for lint, types, coverage and Git hooks. The package has no server or CLI entry point yet.

## Delivery boundary

The first implementation will persist the event and its selected destinations in PostgreSQL, then send signed requests directly. A later stage adds durable scheduling and bounded retries. An HTTP acknowledgement tells us what the receiver returned. Only the receiver can confirm that its business operation completed.

The design excludes billing, strict ordering and exactly-once effects across external systems. See the [product requirements](docs/prd.md) for the scope of each milestone.
