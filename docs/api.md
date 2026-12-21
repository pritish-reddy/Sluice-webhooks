# REST API reference

[Documentation](README.md) / **Integration** · Direct API v1

The local [OpenAPI schema](http://localhost:8000/openapi.json) describes the request and response models, separate bearer schemes and public probes. The [HTTP layer](http-infrastructure.md) generates a fresh `X-Request-ID`. Production hides the schema. Examples use synthetic data. The [hosted developer reference](https://sluice.site/docs/reference) displays its configured API base.

[Credentials](#credentials) · [Routes](#routes) · [Publish](#publish-an-event) · [Idempotency](#idempotency) · [Pagination](#pagination) · [Errors](#errors)

The [public developer reference](http://localhost:3000/docs/reference) reports the default version paths and success fields from [local OpenAPI](../web/scripts/reference.mjs). The [dashboard client](../web/src/lib/api.ts) handles human requests. [Server-side publisher examples](../web/src/lib/snippets.ts) deliberately omit the workspace override.

## Credentials

| Caller | Credential | Workspace |
| --- | --- | --- |
| Dashboard | Clerk session as a bearer token | Workspace paths select their own scope. Other management operations require `X-Workspace-Id` and current membership. |
| Publisher | Workspace API key as a bearer token | Derived from the credential. Reject an attempted override. |
| Webhook receiver | Endpoint signing secret | Used only to verify [incoming signed deliveries](webhooks.md) |

Accept JSON request bodies. Resource IDs in paths, bodies and response fields are public UUIDs. Use UTC for response timestamps. The API never accepts an internal database ID as proof of ownership.

## Routes

### Process liveness

**Implemented** · `GET /health` is public and unversioned. A responsive process returns HTTP 200 with `Content-Type: application/json` and this body.

```json
{"status":"ok"}
```

The probe makes no database or network calls. It reports only that the process can serve a request. See [local setup](contributing.md#run-the-api) for the server command.

### Database readiness

**Implemented** · Public `GET /ready` checks out a connection and executes `SELECT 1`. HTTP 200 with `application/json` means the database responded within the configured deadline. The probe checks connectivity only. [Migrations](contributing.md#database-migrations) run independently.

```json
{"status":"ready"}
```

Pool exhaustion, timeouts and database errors return HTTP 503 with `application/problem+json`. The [local outage drill](operations.md#local-database-outage) verified this response.

```json
{
  "type": "about:blank",
  "title": "Service Unavailable",
  "status": 503,
  "code": "database_unavailable",
  "request_id": "req_1234567890abcdef1234567890abcdef"
}
```

The problem's `request_id` matches `X-Request-ID`. The response omits driver messages and connection details. [Allowed browser origins](http-infrastructure.md#cors) can read the header on failures too.

### Dashboard routes

Supply `Authorization: Bearer <session_token>` from the [signed-in browser](authentication.md). The default prefix is `/v1`. Change it with `SLUICE_API_PREFIX`.

| Method | Path | Success |
| --- | --- | --- |
| GET | `/v1/me` | 200 with resolved user |
| POST | `/v1/workspaces` | 201 with the workspace and owner role |
| GET | `/v1/workspaces` | 200 with accessible workspaces |
| GET | `/v1/workspaces/{id}` | 200 with workspace details |
| GET | `/v1/workspaces/{id}/members` | 200 with authorized membership data |

Creation accepts only `{"name":"SignFlow","slug":"signflow"}`. Trim both fields. Names allow 1–150 characters. [Slug rules](database.md#workspaces) apply after trimming. Unknown fields, including owner or member overrides, return 422. Duplicate slugs return 409. The owner comes from the verified session.

#### Example responses

`GET /v1/me` returns `Profile`. An email is optional.

```json
{"id":"73ef0890-ca3a-4bf7-b095-cd1049db3297","email":null,"full_name":null,"avatar_url":null}
```

`POST /v1/workspaces` takes `WorkspaceCreate`. Creation and detail return `WorkspaceView`. A list returns these same objects in `items`.

```json
{
  "id":"5bc05ed2-b39d-4772-b3f1-a19347e01b29",
  "name":"SignFlow","slug":"signflow","role":"owner",
  "created_at":"2026-01-01T12:00:00Z","updated_at":"2026-01-01T12:00:00Z"
}
```

`GET /v1/workspaces/{id}/members` returns a page of `MemberView` objects. Each `id` identifies the public user. Both roles can read this list.

```json
{
  "items":[{"id":"73ef0890-ca3a-4bf7-b095-cd1049db3297","role":"owner","full_name":null,"avatar_url":null,"joined_at":"2026-01-01T12:00:00Z"}],
  "has_more":false,"next_cursor":null
}
```

### Direct webhook API

Use a Clerk session for all operations below except `POST /events`. Send `X-Workspace-Id: <workspace UUID>` on application, endpoint, event history, delivery and overview requests. A foreign resource returns 404. A member attempting an owner operation receives 403. All IDs are UUIDs. Lists use [pagination](#pagination). Creation returns 201, reads and updates 200 and revocation 204.

| Method | Path | Purpose |
| --- | --- | --- |
| POST, GET | `/v1/workspaces/{id}/api-keys` | Owner creates a credential or reads metadata |
| DELETE | `/v1/workspaces/{id}/api-keys/{key_id}` | Owner revokes a credential |
| POST, GET | `/v1/applications` | Register or list recipients |
| GET, PATCH | `/v1/applications/{id}` | Inspect or update a recipient |
| POST, GET | `/v1/applications/{id}/endpoints` | Register or list destinations |
| GET, PATCH | `/v1/endpoints/{id}` | Inspect or change destination settings |
| POST | `/v1/endpoints/{id}/test` | Send synthetic data to an approved endpoint |
| POST, GET | `/v1/events` | Publish or list events |
| GET | `/v1/events/{id}` | Inspect an event |
| GET | `/v1/events/{id}/deliveries` | List the selected destinations and outcomes |
| GET | `/v1/deliveries` | Filter delivery history by status |
| GET | `/v1/deliveries/{id}` | Inspect one logical delivery |
| GET | `/v1/deliveries/{id}/attempts` | Inspect ordered attempts |
| POST | `/v1/deliveries/{id}/replay` | Owner starts one eligible direct attempt, 200 with result |
| POST | `/v1/endpoints/{id}/rotate-secret` | Owner replaces signing key immediately |
| GET | `/v1/overview` | Workspace totals, durations, recent records and chart data |

#### Management

- Keys accept `{"name":"Publisher","expires_at":"2030-01-01T00:00:00Z"}`. Expiration is optional and must be in the future with an offset. Save `key` once. Reads expose the identification prefix, creation, last use, expiration and revocation times. DELETE revokes immediately for subsequent publications. Only owners manage keys.
- Applications accept `{"name":"HireStack","external_id":"cus_1001","metadata":{}}`. Only the name is required. PATCH those fields or `is_active`. Duplicate workspace external IDs return 409. Clear an external ID with null.
- Endpoints accept `{"url":"https://receiver.example/hook","subscriptions":["document.completed"],"description":"HR","is_enabled":true}`. URL and subscriptions are required. Up to 50 distinct, case-sensitive names of at most 255 characters use letters, digits, underscores and hyphens in dot-separated segments. PATCH replaces only supplied fields, including the entire supplied subscription list. Empty subscriptions match nothing. Null clears a description. Set `is_enabled` false to archive without deleting history. Disabled endpoints still count toward the cap.
- Only issuance, URL replacement and rotation return `signing_secret`. URL edits and rotation require an owner. Use the current key for all future transmissions. Endpoint tests accept no payload and create a synthetic `sluice.test` event for that single enabled destination, independent of subscriptions. Inspect results through the returned event Location.
- Replay accepts an optional `{"reason":"Receiver restored"}`. Keep reasons free of sensitive data. The response has `id`, `status` and `attempt_number`. Only `failed` and `unknown` are eligible. Ineligible or competing claims return 409. Unapproved targets can return 422. See [replay rules](reliability.md#replay-rules).

#### History and overview

Events and delivery lists accept `application_id`, `endpoint_id`, `type`, `status`, `since` (inclusive) and `until` (exclusive). Use offset timestamps. Event filtering by endpoint or status requires a matching delivery. Status means the logical delivery's current state. Sort by descending creation time and UUID. Attempts sort by increasing attempt number. Use cursors with the same caller, workspace, parent and filters.

Event summaries include the application, type, creation timestamp and synthetic flag. Detail adds `data` and `metadata`. Delivery records include application, event and endpoint IDs, type, status, attempt count and timestamps. Attempts expose number, start, signing and finish timestamps, duration in milliseconds, optional HTTP status, classified error and manual reason. No receiver response body is returned. See [response contracts](../src/sluice/webhooks/responses.py).

`GET /v1/overview?days=7` covers the current UTC day and preceding days back to `since` at midnight (1–90 days). Synthetic tests count. PostgreSQL computes totals using event and delivery creation time.

| Field | Definition |
| --- | --- |
| `total_events`, `total_deliveries` | Accepted events including zero matches, and logical deliveries |
| `successful`, `failed`, `incomplete` | Current delivered, failed and remaining pending, delivering or unknown counts |
| `success_rate` | Successful divided by all deliveries, fraction or null for no deliveries |
| `average_duration_ms`, `max_duration_ms` | Completed attempt durations for those deliveries, including replay. Null if absent |
| `recent_events`, `recent_failures` | Up to five newest events and five currently failed deliveries by creation |
| `series` | Ascending nonempty UTC delivery dates with `date`, `deliveries`, `successful` and `failed` |

Replays can change historical buckets. Totals and recent lists can observe different commits during concurrent publication.

## Publish an event

```http
POST /v1/events HTTP/1.1
Host: api.sluice.example
Authorization: Bearer <workspace-api-key>
Content-Type: application/json
```

```json
{
  "application_id": "99147655-a4ef-4c1f-8c22-5c47ef9be789",
  "type": "document.completed",
  "data": {"document_id": "doc_123"},
  "metadata": {"source": "signing"}
}
```

`POST /v1/events` accepts a publisher bearer only. Omit workspace headers and query parameters. Overrides, unknown fields and `Idempotency-Key` return 422. Inactive applications return 409. `application_id` selects one active recipient. `type` is an exact subscription name. `data` is the business object saved as `payload`. Optional `metadata` defaults to an empty object and stays on the publisher side.

```http
HTTP/1.1 201 Created
Location: /v1/events/301ba785-7134-48e3-a937-9b371bceaa21
Content-Type: application/json
```

```json
{
  "id": "301ba785-7134-48e3-a937-9b371bceaa21",
  "application_id": "99147655-a4ef-4c1f-8c22-5c47ef9be789",
  "type": "document.completed",
  "status": "accepted",
  "delivery_count": 3,
  "created_at": "2026-12-19T10:05:01Z"
}
```

`accepted` describes the committed publication. Delivery outcomes live under the event’s deliveries. Zero matches returns 201 with a count of zero. A receiver’s 503 remains an attempt outcome.

## Idempotency

Every submission can create a separate event. The current API rejects `Idempotency-Key` with 422. Check the original event before submitting again. The table below describes the proposed recovery milestone.

| Condition with support enabled | Result |
| --- | --- |
| Absent key | Independent publication |
| New key within workspace and application | 201 with new event |
| Same key and equivalent normalized input | 200 with original event ID, no new deliveries |
| Same key and different input | 409 with `idempotency_conflict` |
| Same key in another application | Independent publication after authorization |

Include event type, data, metadata and the recipient in the comparison. Reject ambiguous duplicate JSON keys. Reserve the key while the event is retained. Publish a precise retention window before clients rely on expiry.

## Pagination

Use `limit` (1–100, default 25) and pass the returned `next_cursor` unchanged as `cursor`. All paginated lists return `items`, `has_more` and `next_cursor`. The last page has a null cursor. Workspaces sort by creation time and public workspace UUID descending. Members sort by join time and public user UUID descending. Concurrent changes can affect later pages.

A signed position binds the list, user and, for members, workspace. Each page rechecks access. A malformed, changed or wrong-scope cursor returns 422. Restart pagination after key rotation. The dashboard prompts a refresh for invalid continuation requests and displays a validated request ID on API failures. History cursors bind filters and attempts are ordered by number.

## Errors

JSON writes including workspace creation return 413 if the streamed request exceeds `SLUICE_WEBHOOK_BODY_LIMIT`. Publication, endpoint tests and owner replay share a rolling process limit of 30 requests per minute by default. Rejection returns 429 with `delivery_rate_limited`, a request ID and `Retry-After` in seconds before a new event or replay attempt is committed. A zero-match publication counts. Previously committed deliveries are unchanged. Reconcile ambiguous prior requests before submitting again.

Handled application errors follow [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457.html) with `application/problem+json`. Clients should use `code` for branching and `request_id` for support.

```json
{
  "type": "urn:sluice:problem:route_not_found",
  "title": "Route not found",
  "status": 404,
  "detail": "The requested resource could not be found.",
  "instance": "/missing",
  "code": "route_not_found",
  "request_id": "req_1234567890abcdef1234567890abcdef"
}
```

`invalid_session` returns 401 with `WWW-Authenticate: Bearer`. Both `verification_unavailable` and `database_unavailable` return 503. Missing and inaccessible workspaces share `workspace_not_found`. Only a confirmed duplicate slug yields `slug_conflict`. See the [implemented error boundary](http-infrastructure.md#error-responses).

| HTTP | Meaning | Caller action |
| --- | --- | --- |
| 400, 413, 422 | Malformed, oversized or invalid input | Correct the request |
| 401 | Missing or invalid credentials | Obtain valid credentials |
| 403 | Known member lacks permission | Ask an owner |
| 404 | Missing or outside visible scope | Check identifier and active workspace |
| 409 | Slug or publication conflict | Resolve the conflicting input |
| 429 | Quota exhausted | Respect retry guidance |
| 500, 503 | Unexpected failure or unavailable dependency | Keep the request ID and reconcile ambiguous writes before retrying |
