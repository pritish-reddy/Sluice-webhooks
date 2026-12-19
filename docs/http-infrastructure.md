# HTTP infrastructure

The HTTP foundation provides request correlation, structured application logs, RFC 9457 problem responses, and explicit CORS configuration. It does not add authentication or authorization.

## Request lifecycle

```mermaid
flowchart LR
    A[Request] --> B[Request correlation middleware]
    B --> C[CORS middleware]
    C --> D[Error rendering boundary]
    D --> E[FastAPI routing]
    E --> F[Handled exception handlers]
    F --> D
    D --> C
    C --> B
    B --> G[Completion log]
```

Request correlation is the outer middleware. CORS is inside it and wraps the ordinary-exception rendering boundary. FastAPI routing and handled HTTP exceptions remain inside the boundary. This order ensures handled and unexpected application responses receive CORS headers for allowed browser origins, while correlation adds `X-Request-ID` to every response.

## Request correlation

Sluice generates a server-side `req_` ID for every HTTP request. The ID is returned as `X-Request-ID`, stored in an isolated contextvar and exposed as `request.state.request_id`. Incoming `X-Request-ID` values are ignored, preventing client control of logs or injected response identifiers.

The middleware is pure ASGI. It does not buffer response bodies or streaming responses. Context is reset after completion, cancellation, or exception, independently of completion logging. If a response has already started, streaming exceptions do not attempt to send a second HTTP response.

## Structured logging

Structlog emits readable development logs and JSON production logs. Application logging uses one process-wide structlog configuration, so repeated test application creation does not add handlers.

At request entry Sluice binds `request_id` to structlog context variables. Route and service logs inherit it through `merge_contextvars`. Structlog and custom request contexts are restored with their original tokens in the completion cleanup path.

| Field | Meaning |
| --- | --- |
| `timestamp` | UTC ISO timestamp |
| `level` | Log level |
| `request_id` | Correlation ID |
| `method` | HTTP method |
| `route_template` | Route template when available |
| `http_status` | Final HTTP status |
| `duration_ms` | Monotonic elapsed milliseconds |

Logs include no authorization headers, cookies, JWTs, API keys, webhook secrets, database URLs, request or response bodies, or query parameters.

## Error responses

Errors use `application/problem+json` and this shape:

| Field | Meaning |
| --- | --- |
| `type` | Stable URN problem classification |
| `title` | HTTP-appropriate human title |
| `status` | Matching HTTP status |
| `detail` | Safe description |
| `instance` | Request path when applicable |
| `code` | Machine-readable application code |
| `request_id` | Correlation ID |

Example:

```json
{
  "type": "urn:sluice:problem:route_not_found",
  "title": "Route not found",
  "status": 404,
  "detail": "The requested resource could not be found.",
  "instance": "/missing",
  "code": "route_not_found",
  "request_id": "req_example"
}
```

HTTP exceptions preserve legitimate status-specific headers. Validation details are omitted rather than echoing input values. Unexpected exceptions return a generic 500 response without traceback or database detail.

HTTP exception details are never reflected into public responses. Statuses use reviewed generic descriptions, including bad requests, authentication and authorization failures, conflicts, validation failures, quotas, internal failures and unavailable services. `SluiceError` detail text is public and must contain only explicitly reviewed safe content. Arbitrary database URLs, bearer tokens, API keys, paths and SQL fragments are not serialized.

## CORS

CORS is separate from authentication and authorization. CORS controls browser-origin access in front of the API; application credentials and workspace membership remain independent responsibilities.

| Setting | Default |
| --- | --- |
| `SLUICE_CORS_ALLOWED_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` |

The setting accepts a JSON array or comma-separated origins. Origins must be explicit HTTP(S) origins with no wildcard, credentials, path, query, or fragment. Production rejects arbitrary HTTP origins; HTTPS origins are suitable for deployed dashboards. Credentials are enabled, while only explicit origins are allowed.

Methods are `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS`, and `HEAD`. Required headers are `Authorization`, `Content-Type`, `X-Workspace-Id`, and `X-Request-ID`. `X-Request-ID` is exposed to browser clients.

## Known limitations

- Authentication and authorization middleware are not implemented.
- Database readiness is still the existing probe contract and may need reconciliation to include `request_id` in its JSON body.
- Application-specific exceptions should remain small and map to stable Problem Details codes.
- The direct delivery foundation remains pending.
- Process-level `BaseException` subclasses and cancellation propagate rather than becoming application Problem Details responses.
- A streaming exception after `http.response.start` propagates without a second response or appended Problem Details JSON.

## Verified behavior

Local unit and API checks cover generated and concurrent request IDs, context isolation, unsafe external-ID rejection, structured completion fields, validation and 404/405 handling, application and unexpected exceptions, header preservation, CORS allow/disallow/preflight behavior, request and application log correlation, cancellation and context cleanup, streaming failure boundaries, and existing health/readiness behavior. Database outage tests are separate and were not run or modified during this milestone.
