# PostgreSQL schema

[Documentation](README.md) / **Database** · Revision `0002`

[Revision `0001`](../migrations/versions/0001_identity_and_workspace_foundation.py) creates four application tables for identity and tenancy. Alembic tracks its revision in `alembic_version`. [Revision `0002`](../migrations/versions/0002_direct_webhooks.py) adds eight direct webhook tables. They separate a published event, its destinations and each delivery attempt.

[Relationships](#relationships) · [Tables](#tables) · [Ownership constraints](#ownership-constraints) · [Indexes](#indexes) · [Design review](#design-review)

| Domain | Tables | Responsibility |
| --- | --- | --- |
| Identity and tenancy | [users](#users), [auth_identities](#auth_identities), [workspaces](#workspaces), [workspace_members](#workspace_members) | Establish identity and workspace access |
| Credentials | [api_keys](#api_keys) | Authenticate a publishing system |
| Configuration | [applications](#applications), [endpoints](#endpoints), [endpoint_subscriptions](#endpoint_subscriptions), [endpoint_secrets](#endpoint_secrets) | Select and sign for the intended recipient |
| Delivery | [events](#events), [deliveries](#deliveries), [delivery_attempts](#delivery_attempts) | Record the business fact and each transmission |

## Version compatibility

Target PostgreSQL 17.12 on Supabase and retain PostgreSQL 18.7 locally. Revisions `0001` and `0002` use identity columns, [`gen_random_uuid()`](https://www.postgresql.org/docs/17/functions-uuid.html), JSONB, partial indexes and composite references. The application uses ordinary `RETURNING`, conflict handling, timestamp functions and row locks. The SQL review found no dependence on [PostgreSQL 18 additions](https://www.postgresql.org/docs/18/release-18.html) such as UUIDv7 or `OLD` and `NEW` in `RETURNING`. Verify each revision and real queries on [both versions](testing.md#continuous-integration). Local Docker results cannot establish hosted pooler behavior.

## Connection management

For managed connection limits and Data API controls see [deployment](deployment.md#database-and-schema).

The [implemented application](architecture.md#database-request-flow) uses SQLAlchemy 2.x with the asyncpg dialect. `create_async_engine` selects SQLAlchemy's [async-compatible queue pool](https://docs.sqlalchemy.org/en/21/core/pooling.html). No second driver pool exists. The [settings reference](contributing.md#database-settings) lists limits in seconds.

Each engine can check out up to `pool_size + max_overflow` connections. The initial five persistent slots plus five overflow slots allow ten per process. Four single-app Uvicorn processes can therefore use 40 connections. Multiply again by replica count and reserve database capacity for administrators, migrations and future workers. Pools start empty and discard excess connections on return.

For production budget 2 persistent slots and 1 overflow slot per process initially, allowing 6 across a rolling replacement plus separate operator capacity. Production asyncpg connections request `search_path=sluice` for both roles. Keep that dedicated schema outside the Data API. Existing local schemas stay unchanged. This namespace separates hosted data from exposed schemas. Workspace boundaries still depend on scoped application queries.

Online Alembic locks the current database with `pg_try_advisory_xact_lock(736586221, 1)` in its DDL transaction. Competing invocations fail immediately. Production also checks `current_schema()` before running migrations. Commit, rollback or disconnect releases the lock. Coordinate the whole release separately because the lock covers one command.

### Session and transaction ownership

Use `async with database.sessions() as session` outside HTTP or `Depends(get_session)` in FastAPI. Each independent task owns a new session. Merely creating a session does not check out a connection. The factory disables autoflush and expiration on commit. Use `await session.flush()` when generated values are needed before commit. An explicit `async with session.begin()` commits on success and rolls back on exception. Explicit `commit()` and `rollback()` are also available. Closing a session rolls back unfinished work and permanently closes that session. Request completion never commits a write.

Development and integration use [separate PostgreSQL clusters](contributing.md#local-postgresql). [Migration tests](testing.md#postgresql-integration) use transaction-local search paths and roll back their schemas. Readiness still verifies connectivity only.

### Migration ownership

The [Alembic environment](../migrations/env.py) imports [registered models](../src/sluice/db/metadata.py) from the identity, workspace and webhook packages. The online CLI constructs one `Database` from `Settings`, uses the existing asyncpg connection and TLS policy, and disposes the engine on exit. Tests can supply their own transaction through `run_sync`. [Run migrations explicitly](contributing.md#database-migrations). FastAPI startup does no DDL.

## Relationships

**Implemented in `0001`.** Each identity belongs to one user. A membership links one user to one workspace.

```mermaid
erDiagram
    users ||--o{ auth_identities : authenticates
    users ||--o{ workspace_members : joins
    workspaces ||--o{ workspace_members : contains
```

The database permits a workspace with zero members. The [workspace service](../src/sluice/workspaces/service.py) creates both rows in one transaction. An owner insert failure rolls back both. Only a conflict on `uq_workspaces_slug` maps to 409. Future membership writers must serialize changes that could remove the last owner.

**Implemented in `0002`.** Credentials, recipient configuration and delivery reference the foundation.

```mermaid
erDiagram
    users ||--o{ api_keys : creates
    workspaces ||--o{ api_keys : owns
    workspaces ||--o{ applications : manages
    applications ||--o{ endpoints : configures
    endpoints ||--o{ endpoint_subscriptions : filters
    endpoints ||--o{ endpoint_secrets : signs
    applications ||--o{ events : receives
    events ||--o{ deliveries : generates
    endpoints ||--o{ deliveries : targets
    deliveries ||--o{ delivery_attempts : records
```

## Tables

In `0001`, PostgreSQL generates each internal `id` as `BIGINT GENERATED ALWAYS AS IDENTITY`. Primary keys are named `pk_users`, `pk_auth_identities`, `pk_workspaces` and `pk_workspace_members`. Join on these keys internally. For users and workspaces, `gen_random_uuid()` supplies a native UUID. Dashboard schemas expose only `public_id` as `id`.

Store timestamps as `TIMESTAMPTZ` and return UTC. `now()` uses the transaction start time. It initializes `created_at`, `updated_at` and `joined_at` on insert. Services must set `updated_at=func.now()` explicitly in each update to a user or workspace. There is no update trigger or implicit ORM write.

### users

**Implemented.** `uq_users_public_id` makes the public identifier unique. [ADR 003](decisions/0003-optional-contact-email.md) changes the original required email to optional contact data because a verified session may lack an email. Never fabricate an address or use it to identify or merge users.

| Column | PostgreSQL type | Rules | Reference |
| --- | --- | --- | --- |
| `id` | `BIGINT` | PK · identity · required | — |
| `public_id` | `UUID` | required · unique · default gen_random_uuid() | — |
| `email` | `VARCHAR(320)` | optional · non-unique | — |
| `full_name` | `VARCHAR(255)` | optional | — |
| `avatar_url` | `TEXT` | optional | — |
| `created_at` | `TIMESTAMPTZ` | required · default NOW() | — |
| `updated_at` | `TIMESTAMPTZ` | required · default NOW() | — |

### auth_identities

**Implemented mapping.** `fk_auth_identities_user_id_users` references the local user. The [verifier](authentication.md#local-resolution) binds each server-configured `provider` namespace permanently to one trusted Clerk issuer and takes `provider_user_id` from its verified subject. Never accept a caller-selected namespace. A second issuer needs a distinct namespace. Sharing one would require adding issuer to the key first. Record login time only for an identified login.

| Column | PostgreSQL type | Rules | Reference |
| --- | --- | --- | --- |
| `id` | `BIGINT` | PK · identity · required | — |
| `user_id` | `BIGINT` | required | `users.id` |
| `provider` | `VARCHAR(50)` | required | — |
| `provider_user_id` | `VARCHAR(255)` | required | — |
| `created_at` | `TIMESTAMPTZ` | required · default NOW() | — |
| `last_login_at` | `TIMESTAMPTZ` | optional | — |

**Unique** · `uq_auth_identity_provider` on `(provider, provider_user_id)`

### workspaces

**Implemented.** `uq_workspaces_public_id` and `uq_workspaces_slug` enforce uniqueness independently. Workspace creation trims outer whitespace, lowercases ASCII letters and requires nonempty alphanumeric segments separated by single hyphens. Apply the same normalization on lookup. PostgreSQL enforces uniqueness on the stored value only. Use immutable IDs for ownership.

| Column | PostgreSQL type | Rules | Reference |
| --- | --- | --- | --- |
| `id` | `BIGINT` | PK · identity · required | — |
| `public_id` | `UUID` | required · unique · default gen_random_uuid() | — |
| `name` | `VARCHAR(150)` | required | — |
| `slug` | `VARCHAR(100)` | required · unique | — |
| `created_at` | `TIMESTAMPTZ` | required · default NOW() | — |
| `updated_at` | `TIMESTAMPTZ` | required · default NOW() | — |

### workspace_members

**Implemented.** `ck_workspace_members_role` allows only `owner` and `member`. The same user can hold different roles across workspaces. `fk_workspace_members_workspace_id_workspaces` and `fk_workspace_members_user_id_users` reference their parents. All three foundation foreign keys use PostgreSQL's default `NO ACTION` on delete. There are no cascading ORM relationships.

| Column | PostgreSQL type | Rules | Reference |
| --- | --- | --- | --- |
| `id` | `BIGINT` | PK · identity · required | — |
| `workspace_id` | `BIGINT` | required | `workspaces.id` |
| `user_id` | `BIGINT` | required | `users.id` |
| `role` | `VARCHAR(20)` | required · default member | — |
| `joined_at` | `TIMESTAMPTZ` | required · default NOW() | — |

**Unique** · `uq_workspace_member` on `(workspace_id, user_id)`

### Direct webhook tables

The following eight tables and their [ownership constraints](#ownership-constraints) are added by `0002`. All deletes use NO ACTION. Configuration changes preserve accepted history.

### api_keys

Store a verification digest. The prefix is a display hint and may collide. Use the unique digest for lookup when using a deterministic verification scheme.

| Column | PostgreSQL type | Rules | Reference |
| --- | --- | --- | --- |
| `id` | `BIGINT` | PK · identity · required | — |
| `public_id` | `UUID` | required · unique · default gen_random_uuid() | — |
| `workspace_id` | `BIGINT` | required | `workspaces.id` |
| `created_by` | `BIGINT` | required | `users.id` |
| `name` | `VARCHAR(150)` | required | — |
| `key_prefix` | `VARCHAR(32)` | required | — |
| `key_hash` | `VARCHAR(255)` | required · unique | — |
| `last_used_at` | `TIMESTAMPTZ` | optional | — |
| `expires_at` | `TIMESTAMPTZ` | optional | — |
| `revoked_at` | `TIMESTAMPTZ` | optional | — |
| `created_at` | `TIMESTAMPTZ` | required · default NOW() | — |

### applications

One downstream recipient. An external ID can repeat in another workspace. Multiple missing external IDs are allowed.

| Column | PostgreSQL type | Rules | Reference |
| --- | --- | --- | --- |
| `id` | `BIGINT` | PK · identity · required | — |
| `public_id` | `UUID` | required · unique · default gen_random_uuid() | — |
| `workspace_id` | `BIGINT` | required | `workspaces.id` |
| `name` | `VARCHAR(150)` | required | — |
| `external_id` | `VARCHAR(255)` | optional | — |
| `metadata` | `JSONB` | required · default {} | — |
| `is_active` | `BOOLEAN` | required · default true | — |
| `created_at` | `TIMESTAMPTZ` | required · default NOW() | — |
| `updated_at` | `TIMESTAMPTZ` | required · default NOW() | — |

**Unique** · `uq_application_external_id` on `(workspace_id, external_id)`

**Unique** · `uq_application_workspace` on `(workspace_id, id)`

### endpoints

One destination for an application. Disabling an endpoint preserves its history. Recheck destination safety before every send.

| Column | PostgreSQL type | Rules | Reference |
| --- | --- | --- | --- |
| `id` | `BIGINT` | PK · identity · required | — |
| `public_id` | `UUID` | required · unique · default gen_random_uuid() | — |
| `workspace_id` | `BIGINT` | required | Composite below |
| `application_id` | `BIGINT` | required | Composite below |
| `url` | `TEXT` | required | — |
| `description` | `TEXT` | optional | — |
| `is_enabled` | `BOOLEAN` | required · default true | — |
| `created_at` | `TIMESTAMPTZ` | required · default NOW() | — |
| `updated_at` | `TIMESTAMPTZ` | required · default NOW() | — |

**Unique** · `uq_endpoint_application` on `(workspace_id, application_id, id)`

### endpoint_subscriptions

One row per exact event type. Matching subscriptions never expand the query beyond the selected application.

| Column | PostgreSQL type | Rules | Reference |
| --- | --- | --- | --- |
| `id` | `BIGINT` | PK · identity · required | — |
| `endpoint_id` | `BIGINT` | required | `endpoints.id` |
| `event_type` | `VARCHAR(255)` | required | — |
| `created_at` | `TIMESTAMPTZ` | required · default NOW() | — |

**Unique** · `uq_endpoint_subscription` on `(endpoint_id, event_type)`

### endpoint_secrets

Separate key material from endpoint configuration. Keep the decryption key outside this table. A partial unique index on endpoint ID where revocation is null enforces a single current key. Prior encrypted rows remain revoked.

| Column | PostgreSQL type | Rules | Reference |
| --- | --- | --- | --- |
| `id` | `BIGINT` | PK · identity · required | — |
| `public_id` | `UUID` | required · unique · default gen_random_uuid() | — |
| `endpoint_id` | `BIGINT` | required | `endpoints.id` |
| `encrypted_secret` | `BYTEA` | required | — |
| `key_version` | `INTEGER` | required · default 1 | — |
| `created_at` | `TIMESTAMPTZ` | required · default NOW() | — |
| `expires_at` | `TIMESTAMPTZ` | optional | — |
| `revoked_at` | `TIMESTAMPTZ` | optional | — |

### events

An immutable accepted fact. Keep routing columns relational and customer data in JSONB. Idempotency columns remain reserved and unused. `body BYTEA NOT NULL` preserves the exact signed JSON. `synthetic BOOLEAN NOT NULL DEFAULT false` marks endpoint tests.

| Column | PostgreSQL type | Rules | Reference |
| --- | --- | --- | --- |
| `id` | `BIGINT` | PK · identity · required | — |
| `public_id` | `UUID` | required · unique · default gen_random_uuid() | — |
| `workspace_id` | `BIGINT` | required | Composite below |
| `application_id` | `BIGINT` | required | Composite below |
| `event_type` | `VARCHAR(255)` | required | — |
| `idempotency_key` | `VARCHAR(255)` | optional | — |
| `request_hash` | `VARCHAR(64)` | optional | — |
| `payload` | `JSONB` | required | — |
| `metadata` | `JSONB` | required · default {} | — |
| `created_at` | `TIMESTAMPTZ` | required · default NOW() | — |

**Unique** · `uq_event_idempotency` on `(workspace_id, application_id, idempotency_key)`

**Unique** · `uq_event_application` on `(workspace_id, application_id, id)`

### deliveries

One logical obligation per event and endpoint. `destination TEXT NOT NULL` snapshots the approved URL. Count must be nonnegative and status must be pending, delivering, delivered, failed or unknown. Update attempt counts and timestamps in the same transaction as their corresponding attempt changes.

| Column | PostgreSQL type | Rules | Reference |
| --- | --- | --- | --- |
| `id` | `BIGINT` | PK · identity · required | — |
| `public_id` | `UUID` | required · unique · default gen_random_uuid() | — |
| `workspace_id` | `BIGINT` | required | Composite below |
| `application_id` | `BIGINT` | required | Composite below |
| `event_id` | `BIGINT` | required | Composite below |
| `endpoint_id` | `BIGINT` | required | Composite below |
| `status` | `VARCHAR(30)` | required · default pending | — |
| `attempt_count` | `INTEGER` | required · default 0 | — |
| `next_retry_at` | `TIMESTAMPTZ` | optional | — |
| `last_attempt_at` | `TIMESTAMPTZ` | optional | — |
| `delivered_at` | `TIMESTAMPTZ` | optional | — |
| `created_at` | `TIMESTAMPTZ` | required · default NOW() | — |
| `updated_at` | `TIMESTAMPTZ` | required · default NOW() | — |

**Unique** · `uq_event_endpoint_delivery` on `(event_id, endpoint_id)`

### delivery_attempts

One claimed execution. The optional fields `replayed_by BIGINT` referencing users, `reason VARCHAR(255)` and `signed_at TIMESTAMPTZ` preserve replay context and transmission time. Checks constrain state, positive attempt numbers, nonnegative duration and HTTP status 100–599. A missing HTTP status means there may have been no response. Leave response_body empty by default and sanitize diagnostics.

| Column | PostgreSQL type | Rules | Reference |
| --- | --- | --- | --- |
| `id` | `BIGINT` | PK · identity · required | — |
| `public_id` | `UUID` | required · unique · default gen_random_uuid() | — |
| `delivery_id` | `BIGINT` | required | `deliveries.id` |
| `attempt_number` | `INTEGER` | required | — |
| `status` | `VARCHAR(30)` | required · default processing | — |
| `response_status_code` | `INTEGER` | optional | — |
| `response_body` | `TEXT` | optional | — |
| `error_type` | `VARCHAR(100)` | optional | — |
| `error_message` | `TEXT` | optional | — |
| `duration_ms` | `INTEGER` | optional | — |
| `started_at` | `TIMESTAMPTZ` | required · default NOW() | — |
| `finished_at` | `TIMESTAMPTZ` | optional | — |

**Unique** · `uq_delivery_attempt_number` on `(delivery_id, attempt_number)`

## Ownership constraints

The following are multi-column references. Each row describes one foreign key. Independent checks on the individual columns would allow valid IDs to be paired with the wrong recipient.

| Child | Child columns | Parent | Parent columns |
| --- | --- | --- | --- |
| `endpoints` | workspace_id, application_id | `applications` | workspace_id, id |
| `events` | workspace_id, application_id | `applications` | workspace_id, id |
| `deliveries` | workspace_id, application_id, event_id | `events` | workspace_id, application_id, id |
| `deliveries` | workspace_id, application_id, endpoint_id | `endpoints` | workspace_id, application_id, id |

The parent unique keys above provide the referenced column sets. A delivery for application A cannot reference an endpoint for B, even in the same workspace. For attempts, subscriptions and secrets, join through the authorized parent. Protect reads separately. See [ADR 002](decisions/0002-tenant-isolation.md) and [PostgreSQL constraints](https://www.postgresql.org/docs/current/ddl-constraints.html).

## Indexes

**Implemented.** PostgreSQL backs the four primary keys and five unique constraints with unique B-tree indexes of the same names. `uq_workspace_member` supports workspace-first lookups. The additional non-unique B-tree `ix_workspace_members_user_id_workspace_id` on `workspace_members (user_id, workspace_id)` supports listing a user's workspaces.

**Direct indexes.** Revision `0002` adds workspace creation-time and UUID indexes on keys, recipients, destinations, events and deliveries, application event history, status history and delivery recipient/endpoint lookup. The table below includes future candidates. Measure before adding indexes.

| Query | Candidate key or existing constraint |
| --- | --- |
| Resolve publisher credential | Unique `api_keys (key_hash)` |
| Find enabled destinations | `endpoints (workspace_id, application_id, id) WHERE is_enabled` if justified |
| Match exact subscription | Existing unique `(endpoint_id, event_type)` after scoping endpoints |
| Recent application events | `events (workspace_id, application_id, created_at DESC, public_id DESC)` |
| Workspace history | `events (workspace_id, created_at DESC, public_id DESC)` |
| Failures by workspace | `deliveries (workspace_id, status, created_at DESC, public_id DESC)` |
| Ordered attempts | Existing unique `(delivery_id, attempt_number)` |
| Due work, later | `deliveries (next_retry_at, id) WHERE status = 'retry_scheduled'` |

## Transaction rules

1. Create a user and external identity together. On a uniqueness race, roll back the losing insert and resolve the committed identity. Create a workspace and its initial owner in another atomic operation.
2. Resolve application ownership, select matching endpoints, insert the event and create one delivery per match in one transaction. Never send before commit.
3. With idempotency enabled, use the unique key on workspace, application and publication key. A competing insert must resolve to the committed event or take over after rollback. Compare normalized input before returning a duplicate result.
4. Claim an eligible delivery, allocate its attempt number and commit the attempt start atomically. Transmit outside the transaction. Commit the attempt result and guarded delivery update together. A stale completion must not overwrite a newer outcome.

## Design review

Revision `0002` adds immutable event bytes and a destination snapshot. The service refuses to replay to a changed URL. Acceptance time records ingestion. No independent occurrence time, scheduling or durable recovery is promised. A future worker design needs guarded claim ownership and an atomic handoff.

[API contract](api.md) · [Failure windows](architecture.md#failure-windows) · [Verification matrix](testing.md)
