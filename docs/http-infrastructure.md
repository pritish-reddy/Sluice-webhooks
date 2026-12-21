# HTTP infrastructure

[Documentation](README.md) / [Architecture](architecture.md) · Request handling and error contracts

## Request lifecycle

The [application factory](../src/sluice/app.py) registers three pure ASGI middleware layers. Inbound execution order is as follows.

1. [RequestContextMiddleware](../src/sluice/core/middleware.py) binds a fresh ID and observes ASGI response messages.
2. Starlette `CORSMiddleware` handles browser preflight directly. Other requests continue inward.
3. [ErrorRenderingMiddleware](../src/sluice/core/errors.py) renders unexpected exceptions before response start.
4. FastAPI handles routing, dependencies and registered exceptions. Responses pass back through CORS and correlation.

The framework's server error, telemetry and body limit layers wrap this stack. The correlation guarantee applies to HTTP responses passing through the Sluice middleware. Lifespan and other non-HTTP scopes pass through untouched.

## Request correlation

Sluice generates a server-side `req_` ID for every HTTP request. The ID is returned as `X-Request-ID`, stored in an isolated contextvar and exposed as `request.state.request_id`. Incoming `X-Request-ID` values are ignored, preventing client control of logs or injected response identifiers.

The middleware is pure ASGI. It does not buffer response bodies or streaming responses. Context is reset after completion, cancellation, or exception, independently of completion logging. If a response has already started, streaming exceptions do not attempt to send a second HTTP response.

## Structured logging

The first application factory in a process configures structlog once. Production uses JSON. Development and test use readable output. Use separate processes for different log formats. Application logs inherit the server-generated request ID. The [log processor](../src/sluice/core/logging.py) excludes unrelated ambient context. Keep explicit fields safe at every logging call.

| Event | Meaning |
| --- | --- |
| `http.request.error` | One error-level diagnostic for an unexpected exception before response start. Includes exception type, request ID, route template when available and intended status 500 |
| `http.request.completed` | The final body message was sent, including for handled errors and rendered 500s |
| `http.request.cancelled` | Cancellation propagated. Status is null if no response start was sent |
| `http.request.interrupted` | The application exited without sending the final body. A partial stream retains its original status |

Terminal events include method, request ID, route template, observed status and elapsed milliseconds. A successful send to ASGI cannot establish client receipt. Logging failures leave response handling and context cleanup intact. Cancellation and process-level exceptions propagate. After response start, exceptions propagate without a second response or appended problem body.

Keep exception text, traceback values, credentials, SQL parameters, bodies and query strings out of logs. Follow the [logging policy](security.md#http-boundaries) for server logs.

## Error responses

Application errors use `application/problem+json`. The [readiness 503](api.md#database-readiness) has a smaller, stable schema. Browser preflight failures use Starlette's plain-text 400 response.

| Field | Meaning |
| --- | --- |
| `type` | Stable URN problem classification |
| `title` | HTTP-appropriate human title |
| `status` | Matching HTTP status |
| `detail` | Safe description |
| `instance` | Request path when applicable |
| `code` | Machine-readable application code |
| `request_id` | Correlation ID |

See the [API example](api.md#errors) for a correlated 404.

Handled HTTP exceptions preserve status-specific headers such as `Allow`, `WWW-Authenticate` and `Retry-After`. Responses use generic descriptions and omit validation input and arbitrary exception details. Only pass reviewed public fields and headers to `SluiceError`. Unexpected exceptions return a generic `internal_error` problem.

## CORS

`SLUICE_CORS_ALLOWED_ORIGINS` accepts a JSON array of strings or a comma-separated list. An empty value or `[]` explicitly disables browser origins in the settings model. The production [server entry point](../src/sluice/main.py) requires the exact apex for both CORS and Clerk authorized parties.

| Environment | When omitted | Explicit origins |
| --- | --- | --- |
| Development | `http://localhost:3000`, `http://127.0.0.1:3000` | HTTP or HTTPS |
| Test | Empty | HTTP or HTTPS |
| Production | Empty model default, refused at server startup | `https://sluice.site` only on the deployed server |

Use ASCII hostnames, canonical IPv4 addresses or bracketed IPv6 addresses with optional ports 1–65535. Settings lowercase the scheme and host, compress IPv6 and omit default ports. Spaces around commas are allowed. Origins containing whitespace, credentials, wildcards, paths (including a trailing slash), queries or fragments fail validation.

Allowed methods are `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS` and `HEAD`. Explicit headers are `Authorization`, `Content-Type`, `X-Workspace-Id` and `X-Request-ID` in addition to browser-safelisted headers. Allowed origins receive credential support and can read `X-Request-ID` on actual responses. CORS cannot establish identity or workspace permissions.

See [regression tests](testing.md#local-tests) and the [live outage drill](operations.md#local-database-outage). [Bearer authentication](authentication.md) and [workspace authorization](security.md#authorization) use the same error boundary.
