# Sluice Roadmap

[Documentation](README.md) / **Development**

Sluice is a deployed direct-delivery MVP. This page describes what I have built, how the project grew, and what I want to work on next. It is a direction, not a schedule.

## What exists today

The current service has Clerk sign-in, multi-tenant workspaces, publisher API keys, applications, endpoint subscriptions and a Next.js dashboard with public developer guides. Publishers can send events, and Sluice matches each event to subscribed endpoints, signs outbound requests with HMAC, and records deliveries and their attempts. Owners can inspect history and manually replay eligible failed or unknown deliveries. The [API reference](api.md), [receiver guide](webhooks.md) and [frontend guide](frontend.md) describe how these pieces work.

Delivery is direct: Sluice saves the event and delivery intent, then sends requests during the publishing call. A slow receiver can make that call wait, and a process interruption can leave committed work unfinished. There is no transactional outbox, distributed worker, automatic retry or publisher idempotency yet. A timeout can mean the receiver acted but its response never reached Sluice, so its outcome stays unknown. See the [delivery design](architecture.md#transaction-boundaries) and [release limits](reliability.md).

## How the project grew

I began with the Python API, PostgreSQL schema, migrations and health checks. I then added verified Clerk identity and workspace permissions before building the publisher API and direct delivery flow. After that, I built the TypeScript and Next.js dashboard, public guides, Docker image and GitHub Actions checks. This order helped me follow an event from an authenticated workspace through a database commit and a signed request to its recorded result.

I also shipped the MVP online. The [verification record](testing.md#production-cleanup) shows the automated checks, and the [release evidence](evidence.md#release-evidence) distinguishes those results from owner-reported production checks.

## What I want to build next

My next major learning goal is system design and distributed systems. I want to add a transactional outbox so an event and its delivery work are saved together, then use a message queue and workers to send that work outside the publisher request. The design currently points to SQS, but the important part is testing the handoff: a worker can stop, a message can be delivered more than once, and a receiver can commit an effect before its response times out.

After durable dispatch, I want to explore bounded retries with backoff, publisher idempotency, and a way to inspect and recover exhausted or interrupted deliveries. I also want to learn where rate limiters, per-workspace quotas, slow-destination isolation, load balancers and caching fit as the service grows. I will add these in stages, use failure and load tests, and measure before adding infrastructure such as caching. The [benchmark plan](benchmarks.md) describes how I want to compare changes.

These are plans, not current features or release promises. Billing and the personal portfolio remain outside this project. I will keep the first priority on reliable delivery, tenant safety and evidence that each change works.
