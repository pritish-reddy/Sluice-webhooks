# REST API reference

[Documentation](README.md) / **Integration** · Draft v1

The local [OpenAPI schema](http://127.0.0.1:8000/openapi.json) advertises [liveness](#process-liveness) and [readiness](#database-readiness). The [HTTP layer](http-infrastructure.md) generates a fresh `X-Request-ID` on both probes and application errors, ignoring client-supplied IDs. Business routes and credentials remain planned. No hosted base URL is available. Examples use synthetic UUIDs.

[Credentials](#credentials) · [Routes](#routes) · [Publish](#publish-an-event) · [Idempotency](#idempotency) · [Pagination](#pagination) · [Errors](#errors)

## Credentials

| Caller | Credential | Workspace |
| --- | --- | --- |
| Dashboard | Clerk session as a bearer token | Membership checked against a path parameter or `X-Workspace-Id` on resource routes |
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

### Pending Day 01 routes

All planned business routes require authentication and use the `/v1` prefix by default.

| Method | Path | Success |
| --- | --- | --- |
| GET | `/v1/me` | 200 with resolved user |
| POST | `/v1/workspaces` | 201 with the workspace and owner role |
| GET | `/v1/workspaces` | 200 with accessible workspaces |
| GET | `/v1/workspaces/{id}` | 200 with workspace details |
| GET | `/v1/workspaces/{id}/members` | 200 with authorized membership data |

Creation accepts `{"name":"SignFlow","slug":"signflow"}`. The verified caller becomes the owner. Supplying an owner override is invalid. Duplicate slugs return 409.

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

List endpoints use `limit` and an opaque `cursor`. Proposed default 25, maximum 100. Return `items`, `has_more` and `next_cursor`. The final page has a null cursor. Order histories by creation time and a unique tie-breaker, descending. Bind the cursor to the filters and scope, reauthorize the request and reject invalid cursors. Order attempts by attempt number.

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

The following guidance also covers planned business routes. See the [implemented error boundary](http-infrastructure.md#error-responses).

| HTTP | Meaning | Caller action |
| --- | --- | --- |
| 400, 413, 422 | Malformed, oversized or invalid input | Correct the request |
| 401 | Missing or invalid credentials | Obtain valid credentials |
| 403 | Known member lacks permission | Ask an owner |
| 404 | Missing or outside visible scope | Check identifier and active workspace |
| 409 | Slug or publication conflict | Resolve the conflicting input |
| 429 | Quota exhausted | Respect retry guidance |
| 500, 503 | Unexpected failure or unavailable dependency | Keep the request ID and reconcile ambiguous writes before retrying |
