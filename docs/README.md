# Sluice documentation

[Repository](../README.md) · [Live guides](https://sluice.site/docs) · [Implementation checkpoint](progress.md)

## Start here

| I am here to… | Read this first |
| --- | --- |
| Get a quick feel for the project | [Product walkthrough](../README.md#how-does-it-work), [screenshots and evidence](evidence.md) and [the engineering journey](engineering-journey.md) |
| Run the app or send an event | [Local setup](contributing.md), then [send your first webhook](workflow.md) |
| Understand how I built it | [Nine architecture diagrams](architecture.md#architecture-diagrams), [the database](database.md) and [the decision records](decisions/README.md) |
| Fix or improve documentation | [Documentation contribution guide](contributing.md#documentation-contributions) |

## Use the platform

- Set up [Clerk and a local account](authentication.md), then register an application and [publish a synthetic event](workflow.md).
- Use the [REST API](api.md) and [error and request ID contracts](http-infrastructure.md) when integrating a publisher.
- [Verify the incoming request](webhooks.md), check [delivery outcomes and manual replay](reliability.md), and review [authorization and destination policy](security.md).
- Review the [web app and its data boundaries](frontend.md) if you work on the console or public guides.

## Review or operate the system

- [Deployment order](deployment.md), [production settings](production-environment.md) and [incident and rollback checks](operations.md)
- [Automated tests and CI](testing.md), [owner-reported production evidence](evidence.md) and [benchmark methodology](benchmarks.md)
- [Product requirements](prd.md), [roadmap](roadmap.md), [contributor instructions](contributing.md) and [progress](progress.md)

## A few terms used throughout

A **workspace** groups a publisher’s keys, customers and history. An **application** represents one customer within it. An **endpoint** is an HTTPS address registered for an application. An **event** is what happened. A **delivery** is the obligation to notify one endpoint about that event, and an **attempt** records one try. [Follow a sample publication](workflow.md)
