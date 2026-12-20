# REST API reference

[Documentation](README.md) / **Integration** · Draft v1

The local [OpenAPI schema](http://localhost:8000/openapi.json) describes both public probes and the five dashboard operations, including the `ClerkSession` bearer scheme, request models, typed responses and problem details. Production hides the schema. The [HTTP layer](http-infrastructure.md) generates a fresh `X-Request-ID` for each request. Delivery and publisher credentials remain planned. No hosted base URL is available.

[Credentials](#credentials) · [Routes](#routes) · [Publish](#publish-an-event) · [Idempotency](#idempotency) · [Pagination](#pagination) · [Errors](#errors)

## Credentials

| Caller | Credential | Workspace |
| --- | --- | --- |
| Dashboard | Clerk session as a bearer token | Current membership checked against the path UUID. Workspace headers cannot grant access. |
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

### Planned delivery milestones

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
| POST | `/v1/deliveries/{id}/replay` | Owner requests recovery of eligible work, 202 when scheduled |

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

`application_id` selects one active recipient. `type` is an exact subscription name. `data` is the business object saved as `payload`. Optional `metadata` defaults to an empty object and stays on the publisher side.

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

Planned for the recovery milestone. Until supported, reject an unsupported `Idempotency-Key` explicitly. Clients must avoid assuming duplicate protection during the direct baseline.

| Condition with support enabled | Result |
| --- | --- |
| Absent key | Independent publication |
| New key within workspace and application | 201 with new event |
| Same key and equivalent normalized input | 200 with original event ID, no new deliveries |
| Same key and different input | 409 with `idempotency_conflict` |
| Same key in another application | Independent publication after authorization |

Include event type, data, metadata and the recipient in the comparison. Reject ambiguous duplicate JSON keys. Reserve the key while the event is retained. Publish a precise retention window before clients rely on expiry.

## Pagination

Use `limit` (1–100, default 25) and pass the returned `next_cursor` unchanged as `cursor`. Both dashboard lists return `items`, `has_more` and `next_cursor`. The last page has a null cursor. Workspaces sort by creation time and public workspace UUID descending. Members sort by join time and public user UUID descending. Concurrent changes can affect later pages.

A signed position binds the list, user and, for members, workspace. Each page rechecks access. A malformed, changed or wrong-scope cursor returns 422. Restart pagination after key rotation. The dashboard prompts a refresh for invalid continuation requests and displays a validated request ID on API failures. Future histories will include filter scope and order attempts by number.

## Errors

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

`invalid_session` returns 401 with `WWW-Authenticate: Bearer`. Both `verification_unavailable` and `database_unavailable` return 503. Missing and inaccessible workspaces share `workspace_not_found`. Only a confirmed duplicate slug yields `slug_conflict`. The table includes planned delivery routes. See the [implemented error boundary](http-infrastructure.md#error-responses).

| HTTP | Meaning | Caller action |
| --- | --- | --- |
| 400, 413, 422 | Malformed, oversized or invalid input | Correct the request |
| 401 | Missing or invalid credentials | Obtain valid credentials |
| 403 | Known member lacks permission | Ask an owner |
| 404 | Missing or outside visible scope | Check identifier and active workspace |
| 409 | Slug or publication conflict | Resolve the conflicting input |
| 429 | Quota exhausted | Respect retry guidance |
| 500, 503 | Unexpected failure or unavailable dependency | Keep the request ID and reconcile ambiguous writes before retrying |
