# Build sequence

[Documentation](README.md) / **Development** · Planned milestones

The direct MVP is deployed. The first three rows capture the path to that release. Later rows describe planned work and the evidence needed to close it.

| Day | Scope | Evidence required to close |
| --- | --- | --- |
| 01 | Backend foundation | Fresh migration, working probes, verified Clerk session and workspace isolation tests |
| 02 | Resource management and direct delivery | Batch 04 backend verified locally, including keys, recipients, destination safeguards, signed publication, history, owner replay and metrics. Batch 05 [console, public site and guides](frontend.md) verified locally. Public HTTPS delivery still needs an approved receiver. |
| 03 | First deployment | [Managed hosting](deployment.md), [passing cleanup checks](testing.md#production-cleanup) and [owner-reported smoke tests](evidence.md) |
| 04 | Portfolio integration | Separate portfolio links to verified product evidence |
| 05 | Outbox and SQS workers | Kill the relay or worker, recover the committed obligation and reconcile duplicate messages |
| 06 | Idempotency, automatic retries and durable recovery | Concurrent publication test and receiver-commit-before-timeout drill |
| 07 | Quotas and security | Tenant fairness, destination controls and credential revocation verified |
| 08 | Scaling and observability | Correlate a delivery across replicas and account for database connection limits |
| 09 | Performance and restoration | Reproducible workload comparison and isolated restore |
| 10 | Public release | Review guarantees, limitations, runnable examples and evidence links |

## Day 01 checklist

- [x] Resolve runtime compatibility, lock dependencies and verify the [development tools and package import](progress.md) (06A).
- [x] Verify the [application factory](architecture.md#local-application), typed settings, lifespan cleanup and public [liveness probe](api.md#process-liveness) locally (06B).
- [x] Verify [PostgreSQL resource management](database.md#connection-management) and [database readiness](api.md#database-readiness) locally (06C).
- [x] Verify liveness and readiness through a [local PostgreSQL outage and restoration](operations.md#local-database-outage) (06C).
- [x] Verify [revision `0001`](progress.md#local-evidence) on empty PostgreSQL, inspect all four foundation tables, reverse, reapply and check for drift (06D).
- [x] Integrate [HTTP infrastructure](http-infrastructure.md) with the database foundation and verify correlated probes during a [live outage](operations.md#local-database-outage) (06E–06F).
- [x] Record [optional email](decisions/0003-optional-contact-email.md) and the [issuer namespace rule](database.md#auth_identities) (06D).
- [x] Test Clerk session verification with synthetic keys, reject invalid tokens and prove concurrent first sign-ins on PostgreSQL.
- [x] Build the [Next.js foundation](../web/README.md) for Clerk and workspaces.
- [x] Verify one [real interactive session](authentication.md#local-browser-smoke-test), workspace persistence and sign-out.
- [x] Prove atomic workspace creation, membership revocation and cross-tenant denial with two users on reused connections.
- [x] Review the Batch 02 diff, run [quality checks](contributing.md#verification) and record actual test results and the migration head.
- [x] Complete Day 01 final verification and record the signed-in browser evidence.

## Scope boundaries

The MVP ends with the first deployed direct delivery. Days 04–10 are later planning targets. AWS, SQS and distributed workers remain outside the MVP. See [ADR 004](decisions/0004-managed-mvp.md). Public demo safety applies from the first deployment. Billing and the personal portfolio code stay outside this repository. Use contingency time for failed acceptance checks before adding optional features.

The [release evidence table](operations.md#release-evidence) tracks readiness separately from plans.

## Planned and deferred

The first distributed delivery step is a transactional outbox, which saves a work record in the event transaction. An SQS relay and background workers can then deliver it separately. Follow with bounded retries, backoff and jitter, publisher idempotency, dead-letter queues and recovery tests that interrupt a worker. Plan per-tenant quotas and slow-destination isolation before increasing concurrency.

Redis, Elasticsearch, OpenTelemetry tracing, Prometheus, Grafana, load balancing and AWS hosting remain later design options. Evaluate each against a specific need. Defer benchmarking and expanded timeout and recovery experiments until the system design implementation. The [benchmark protocol](benchmarks.md) documents the comparison to run.
