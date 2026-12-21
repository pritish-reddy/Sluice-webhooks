# 005 · Keep publication credentials on the publisher server

[Decision log](README.md) · Accepted for the direct console

## Context

The console authenticates people through Clerk. Business publication uses a separate, revocable workspace bearer. A playground needs useful examples and a way to inspect results without turning a human session into a publishing credential.

## Decision

Generate curl, Python and JavaScript locally from the selected application, event type, data and metadata. Use the configured versioned API URL and an environment variable in each example. Run the request from the publisher server. The console can initiate the dedicated endpoint test and owner replay through [management APIs](../api.md#direct-webhook-api).

A browser form that accepted a publisher key would bring a reusable credential into a second execution environment. A Next.js publication proxy would introduce another authorization boundary. The [client](../../web/src/lib/api.ts) implements neither path.

## Trade-off and verification

Developers switch to a terminal to publish a business event. They can test endpoint connectivity from the console first. The [contract tests](../../web/tests/contracts.test.mjs) check scoped headers, the absence of ordinary event publication and credential placeholders. The [console fixture](../../web/tests/console.browser.mjs) renders the generator with intercepted requests. Revisit if FastAPI offers explicitly scoped, short-lived publication capabilities and the receiver safety model supports them.
