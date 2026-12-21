# Sluice documentation

[Repository](../README.md) / **Documentation**

This is a design reference for the first release. The [implementation checkpoint](progress.md) records what runs locally and the next task. The [liveness](api.md#process-liveness) and [database readiness](api.md#database-readiness) probes run locally. [Dashboard routes](api.md#dashboard-routes) use [Clerk authentication](authentication.md). [Direct delivery](api.md#direct-webhook-api) and [receiver verification](webhooks.md) run locally. The verification pages describe how to collect evidence once the corresponding features exist.

## Choose a starting point

| I want to… | Start here | Then read |
| --- | --- | --- |
| Evaluate the product | [Product requirements](prd.md) | [Delivery guarantees](reliability.md) |
| Send my first event | [Customer workflow](workflow.md) | [API contract](api.md) |
| Build a receiver | [Signed webhooks](webhooks.md) | [Failure drills](testing.md#receiver-commits-before-timeout) |
| Review the system | [Architecture](architecture.md) | [Database](database.md) · [Decision log](decisions/README.md) |
| Trace a request | [HTTP infrastructure](http-infrastructure.md) | [Probe and error contracts](api.md) · [Local outage drill](operations.md#local-database-outage) |
| Review tenant safety | [Security](security.md) | [Ownership constraints](database.md#ownership-constraints) |
| Sign in locally | [Dashboard setup](../web/README.md) | [Clerk configuration and browser checklist](authentication.md) |
| Explore the web app | [Frontend architecture](frontend.md) | [Web checks](../web/README.md#verification) · [Local guides](http://localhost:3000/docs) |
| Work on the code | [Contributor guide](contributing.md) | [Build sequence](roadmap.md) · [Verification](testing.md) |
| Prepare deployment | [Managed MVP runbook](deployment.md) | [Environment matrix](production-environment.md) · [Hosting decision](decisions/0004-managed-mvp.md) |
| Evaluate a release | [Operations](operations.md) | [Benchmark protocol](benchmarks.md) |

## Vocabulary

| Term | Meaning in Sluice | Example |
| --- | --- | --- |
| Workspace | Organization publishing events | SignFlow |
| Application | One recipient within that organization | HireStack |
| Endpoint | One configured HTTPS destination | HR service |
| Event | A fact reported by the publisher | A document was completed |
| Delivery | Obligation to notify one endpoint about one event | Notify HR about that document |
| Attempt | A single recorded execution of the delivery | First request timed out |

**Reading the status labels.** A draft describes a contract under review. Planned work has no implementation claim. A verified claim must identify the revision, environment and a reproducible check. Current release evidence belongs in [operations](operations.md).
