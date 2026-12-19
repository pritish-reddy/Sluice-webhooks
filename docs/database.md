# PostgreSQL schema

[Documentation](README.md) / **Database** · Design v1

PostgreSQL holds the published fact, its destinations and the result of every execution separately. A temporary receiver failure updates one delivery and leaves the original event intact. This reference describes the planned schema. No Alembic revision has been verified.

[Relationships](#relationships) · [Tables](#tables) · [Ownership constraints](#ownership-constraints) · [Indexes](#indexes) · [Design review](#design-review)

| Domain | Tables | Responsibility |
| --- | --- | --- |
| Identity and tenancy | [users](#users), [auth_identities](#auth_identities), [workspaces](#workspaces), [workspace_members](#workspace_members) | Establish identity and workspace access |
| Credentials | [api_keys](#api_keys) | Authenticate a publishing system |
| Configuration | [applications](#applications), [endpoints](#endpoints), [endpoint_subscriptions](#endpoint_subscriptions), [endpoint_secrets](#endpoint_secrets) | Select and sign for the intended recipient |
| Delivery | [events](#events), [deliveries](#deliveries), [delivery_attempts](#delivery_attempts) | Record the business fact and each transmission |

## Connection management

The [implemented application](architecture.md#database-request-flow) uses SQLAlchemy 2.x with the asyncpg dialect. `create_async_engine` selects SQLAlchemy's [async-compatible queue pool](https://docs.sqlalchemy.org/en/21/core/pooling.html). No second driver pool exists. The [settings reference](contributing.md#database-settings) lists limits in seconds.

Each engine can check out up to `pool_size + max_overflow` connections. The initial five persistent slots plus five overflow slots allow ten per process. Four single-app Uvicorn processes can therefore use 40 connections. Multiply again by replica count and reserve database capacity for administrators, migrations and future workers. Pools start empty and discard excess connections on return.

### Session and transaction ownership

Use `async with database.sessions() as session` outside HTTP or `Depends(get_session)` in FastAPI. Each independent task owns a new session. Merely creating a session does not check out a connection. The factory disables autoflush and expiration on commit. Use `await session.flush()` when generated values are needed before commit. An explicit `async with session.begin()` commits on success and rolls back on exception. Explicit `commit()` and `rollback()` are also available. Closing a session rolls back unfinished work and permanently closes that session. Request completion never commits a write.

Development and integration use [separate PostgreSQL clusters](contributing.md#local-postgresql). The tests use temporary tables only. Readiness verifies connectivity, with no schema check. The 12 tables below remain a design for future migrations. Alembic must reuse the central settings and TLS policy.

## Relationships

The diagrams split the same schema at the workspace boundary. The first shows who may act. The second shows where data may travel.

```mermaid
erDiagram
    users ||--o{ auth_identities : authenticates
    users ||--o{ workspace_members : joins
    workspaces ||--|{ workspace_members : contains
    users ||--o{ api_keys : creates
    workspaces ||--o{ api_keys : owns
    workspaces ||--o{ applications : manages
```

```mermaid
erDiagram
    applications ||--o{ endpoints : configures
    endpoints ||--o{ endpoint_subscriptions : filters
    endpoints ||--o{ endpoint_secrets : signs
    applications ||--o{ events : receives
    events ||--o{ deliveries : generates
    endpoints ||--o{ deliveries : targets
    deliveries ||--o{ delivery_attempts : records
```

The one-owner minimum is a service invariant. Create the first membership in the workspace transaction and serialize changes that could remove the last owner.

## Tables

Use one shared schema with SQLAlchemy 2.x, asyncpg and Alembic. Each internal `id` is a non-null BIGINT identity primary key. The API maps `public_id` to `id` on exposed resources. Keep integer joins internal. Store timestamps as TIMESTAMPTZ and return UTC. A default on `updated_at` initializes it only. Update it explicitly on changes.

### users

Local user profile. Email is contact data. Never use it to merge identities across providers.

| Column | PostgreSQL type | Rules | Reference |
| --- | --- | --- | --- |
| `id` | `BIGINT` | PK · identity · required | — |
| `public_id` | `UUID` | required · unique · default gen_random_uuid() | — |
| `email` | `VARCHAR(320)` | required | — |
| `full_name` | `VARCHAR(255)` | optional | — |
| `avatar_url` | `TEXT` | optional | — |
| `created_at` | `TIMESTAMPTZ` | required · default NOW() | — |
| `updated_at` | `TIMESTAMPTZ` | required · default NOW() | — |

### auth_identities

Map a verified external subject to one user. Bind each provider namespace to one configured issuer. Record login time only when the application can identify a login.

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

An organization boundary. Treat a slug as a display route. Keep ownership attached to immutable IDs.

| Column | PostgreSQL type | Rules | Reference |
| --- | --- | --- | --- |
| `id` | `BIGINT` | PK · identity · required | — |
| `public_id` | `UUID` | required · unique · default gen_random_uuid() | — |
| `name` | `VARCHAR(150)` | required | — |
| `slug` | `VARCHAR(100)` | required · unique | — |
| `created_at` | `TIMESTAMPTZ` | required · default NOW() | — |
| `updated_at` | `TIMESTAMPTZ` | required · default NOW() | — |

### workspace_members

An owner or member role applies inside exactly one workspace. A user may hold different roles in different workspaces.

| Column | PostgreSQL type | Rules | Reference |
| --- | --- | --- | --- |
| `id` | `BIGINT` | PK · identity · required | — |
| `workspace_id` | `BIGINT` | required | `workspaces.id` |
| `user_id` | `BIGINT` | required | `users.id` |
| `role` | `VARCHAR(20)` | required · default member | — |
| `joined_at` | `TIMESTAMPTZ` | required · default NOW() | — |

**Unique** · `uq_workspace_member` on `(workspace_id, user_id)`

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

Separate key material from endpoint configuration. Keep the decryption key outside this table. Limit v1 to a single current signing secret per endpoint.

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

An immutable accepted fact. Keep routing columns relational and customer data in JSONB. A missing idempotency key opts out of duplicate protection.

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

One logical obligation per event and endpoint. Update attempt counts and timestamps in the same transaction as their corresponding attempt changes.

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

One execution. A missing HTTP status means there may have been no response. Leave response_body empty by default and sanitize diagnostics.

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

Candidate access paths are listed below. Check execution plans on representative data before retaining overlapping indexes. Reuse primary and unique indexes where they already serve the query.

| Query | Candidate key or existing constraint |
| --- | --- |
| Workspaces for a user | `workspace_members (user_id, workspace_id)` |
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

The 12 definitions above preserve the supplied schema. Identity primary keys are shown as required throughout. These are proposed changes or checks for the migration review.

| Stage | Decision needed | Recommended handling |
| --- | --- | --- |
| Foundation | Required email may be missing from a session | Resolve a trusted profile before insert or explicitly migrate email to nullable. Never invent a value or merge by email. |
| Foundation | Multiple Clerk instances | Bind each provider namespace to one trusted issuer. If issuers share a namespace, add issuer to the identity key first. |
| Foundation | Roles and timestamps | Constrain roles to owner and member. Update mutable timestamps explicitly. |
| Direct | Historical destination | Add an immutable destination snapshot or version reference before allowing URL edits. Refuse old sends when the approved target changes. |
| Direct | Event occurrence | The base schema has only ingestion time. Add a dedicated occurrence timestamp before promising an independent event time. |
| Direct | Integrity checks | Require positive attempt numbers, nonnegative durations and counts, valid HTTP status ranges and documented lifecycle states. |
| Recovery | Worker ownership and replay | Add outbox records, safe claim/version fields and an audit trail for actor, reason and replay request. These are outside the initial 12 tables. |

[API contract](api.md) · [Failure windows](architecture.md#failure-windows) · [Verification matrix](testing.md)
