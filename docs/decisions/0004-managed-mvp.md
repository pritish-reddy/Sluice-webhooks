# ADR 004 · Managed hosting for the MVP

[Decision log](README.md) · Accepted for the current release · Deployment unverified

## Context

The first release needs a browser identity flow, an authorization boundary and durable relational data. The limited build window favors testing these contracts before taking on infrastructure operations.

## Decision

Use Vercel for the Next.js build and server, Railway for the persistent FastAPI service, Supabase for PostgreSQL and Clerk for identity. [GitHub Actions](../../.github/workflows/verify.yml) checks both packages and the Docker image in the public monorepo. Keep migrations in Alembic and tenant authorization in FastAPI. The [release plan](../deployment.md) defines credentials, checks and rollback.

### Release boundary

GoDaddy retains registration, Cloudflare handles authoritative DNS and Vercel serves the apex `https://sluice.site` with a www redirect. Use the provider-generated Railway HTTPS origin. Require reviewed GitHub checks before native provider promotion. Keep migration privileges separate from the API and select the unexposed `sluice` schema. Verify [roles, TLS and release recovery](../deployment.md) before public use.

## Alternatives

Self-managed EC2 with RDS would add network configuration, patching and operational work before the first demo. An all-serverless API would require re-evaluating database connection lifetimes and the [direct delivery baseline](0001-direct-delivery.md). Direct browser data access would introduce another authorization boundary. The release uses Docker to reproduce the backend runtime. Native PostgreSQL and uv remain available locally.

## Consequences

Managed builds and database operations reduce initial maintenance. The team must still measure cross-provider latency, cold starts, connection headroom, service quotas and recovery time. Provider outages and changing plan terms can affect availability and cost.

Defer AWS compute, RDS, SQS, Secrets Manager, Redis, distributed workers, transactional outbox, dedicated load balancers, custom reverse proxies, advanced observability and complex orchestration beyond the MVP. Revisit hosting if measured latency, recovery needs or sustained cost justify it. Standard ASGI, PostgreSQL and Alembic leave a migration path to another host. Rehearse data restoration, TLS, issuer continuity and origin changes before cutover.
