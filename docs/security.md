# Security model

[Documentation](README.md) / **Engineering** · Local safeguards and production gates

The sensitive boundary is the path from a workspace credential to an outbound network request. An attacker who can select another recipient or an unapproved URL could cause a disclosure even when authentication succeeds.

## Database credentials and TLS

**Implemented locally.** Keep database URLs in ignored files or inject them through the environment. The [local helper](../scripts/postgres.sh) creates independent random credentials with private file permissions, loopback-only listeners, peer authentication on private sockets and SCRAM password authentication over TCP. Leave the test cluster isolated from development. Never commit or log connection strings, raw settings, exception payloads or private CA material.

`Settings` treats `DATABASE_URL` as a secret and masks it before model validation errors are captured. SQLAlchemy echo is off and statement parameters are hidden. The public readiness response contains no driver diagnostics. Encode reserved characters in the username and password. URL parameters are rejected so they cannot override TLS, timeouts or the target host.

The default `verify-full` mode passes a [Python client SSL context](https://docs.python.org/3/library/ssl.html#ssl.create_default_context) to [asyncpg](https://magicstack.github.io/asyncpg/current/api/index.html). It verifies the certificate chain and hostname with system trust or `DATABASE_SSL_CA_FILE`. Only non-production loopback connections may explicitly disable TLS. A CA file with disabled TLS is invalid.

Review [Data API exposure and grants](deployment.md#database-and-schema) before creating hosted tables. For the Supabase PostgreSQL connection on Railway, inject `DATABASE_URL`, set `SLUICE_ENVIRONMENT=production` and `DATABASE_SSL_MODE=verify-full`, use the provider DNS endpoint and use its trusted CA file or multiline `DATABASE_SSL_CA_PEM` if required. Production uses the private `sluice` schema and a separate runtime role. Verify the connection budget, schema privileges and TLS before deployment. See the [operator evidence](operations.md#release-evidence) for the reported connection and limits of local TLS tests.

## HTTP boundaries

**Implemented locally.** Use a server-generated request ID for correlation. [CORS](http-infrastructure.md#cors) defaults to an empty browser allowlist outside development. Production accepts explicit HTTPS origins only. Always check identity and membership independently, including for requests without an Origin header.

Use only reviewed public error fields. Log a route template and exception type without raw URLs, exception messages, tracebacks, headers, bodies, secrets or SQL parameters. The documented Uvicorn commands disable access logs to avoid recording query strings. Propagated stream failures can still reach server error logging. Review server and proxy redaction separately before deployment.

## Human and machine access

![Human access requires a verified user and current membership. A publisher key grants publication only within its own workspace.](assets/diagrams/multi-tenancy.svg)

| Operation | Workspace owner | Member | Publisher key |
| --- | --- | --- | --- |
| Read workspace and members | Yes | Yes | No |
| Manage credentials | Yes | No | No |
| Manage applications and approved endpoints | Yes | Yes | No |
| Publish business events | Through backend credential | Through backend credential | Own workspace |
| Inspect delivery history | Yes | Yes | No |
| Rotate endpoint keys, change URL or replay | Yes | No | No |

A signed-in user may create a workspace and becomes its owner. Current membership controls workspace actions. Members may register approved destinations and receive the initial secret. Subsequent secret rotation and URL changes require an owner. Expanding machine access requires an explicit permission contract.

## Authentication

- Follow the [Clerk verification and rotation policy](authentication.md). Require an authorized dashboard origin and a verified session. JWT validation is local, so a signed token may outlive sign-out until expiry plus skew.
- Scope access by verified local identity. Email and Clerk organization claims never authorize access. Mask `SLUICE_CURSOR_SIGNING_KEY` and keep it on the API server.
- Issue high-entropy machine credentials. Return the secret once. Store a verification digest, reject revoked or expired credentials and never authorize from the display prefix.
- Keep endpoint signing keys encrypted under separately managed key material. Limit access to the transport component. Redact credentials, raw headers, payloads and receiver responses.

## Authorization

[Membership lookup](../src/sluice/workspaces/authorization.py) joins the requested public workspace UUID to the caller's local user ID on every detail and member request. Missing and foreign workspaces return the same 404. A known member denied by a required role gets 403. Key management and replay enforce owner checks in the service transaction.

The workspace list filters by caller before pagination. Nested reads repeat the caller membership join and filter by the verified workspace. No global counts, tenant headers, connection state or cursor can grant access. The next request after a revocation commits loses access even with the same token. An in-flight statement can finish on its earlier snapshot. PostgreSQL constrains relationships and role values. These read controls depend on application SQL. No row-level security policy is installed.

## Outbound requests

The initial public demo permits HTTPS destinations that resolve only to public IP addresses. The optional operator hostname allowlist can restrict the destinations for all workspaces. Use synthetic payloads for demonstrations. Apply the same checks to registration, ordinary sends and replay.

- Validate destinations on registration and at transmission. Disable automatic redirects. Enforce the destination policy on the actual connection and restrict network egress.
- Reject embedded credentials, private or reserved destinations, localhost names and `.local` names. Keep the test-only loopback exception isolated.
- Bound input size, endpoint count, concurrent sends, response reads, connection waits and elapsed time. Separate receiver credentials and cookies.
- Disable an unsafe target immediately. Preserve destination history for review without exposing secret URL components.

### Connection enforcement

The [transport](../src/sluice/webhooks/transport.py) requires a valid HTTPS URL with a hostname and no embedded credentials or fragment. With an empty `SLUICE_WEBHOOK_DESTINATIONS`, any hostname may be used if every DNS answer is public. When configured, entries can be exact URLs or hostnames; a hostname entry approves every path and port on that exact host, not subdomains. This global setting applies to every workspace. A shared receiver such as webhook.site can receive any tenant's events sent to paths they register, so use synthetic payloads only. Content validation cannot establish that an object is synthetic.

Registration and URL edits validate DNS outside SQL transactions. Each transmission resolves again and rejects the whole answer set if any address fails the public-address policy. HTTPX connects to one validated numeric address, retaining the original Host and TLS server name for certificate verification. Each transmission owns a fresh transport without ambient proxies, redirects or shared cookies. A per-process semaphore limits parallel sends and DNS preflight. The response reader counts raw bytes and never stores receiver content. Network egress restrictions and public TLS need separate deployment verification.

Production sends require HTTPS. The only HTTP exception requires `environment=test`, an exact allowlisted `127.0.0.1` destination and a port of at least 1024. Never expose a test-mode API publicly. Configure the optional host allowlist according to the intended egress policy.

## Demo limits

All JSON writes, including workspace creation, enforce the [streaming body limit](../src/sluice/core/requests.py) before normal parsing. [Delivery admission](../src/sluice/webhooks/transport.py) uses a bounded deque of timestamps per process. One slot covers one authorized publication, endpoint test or eligible replay. A publication can fan out to the configured endpoint limit. A failed transaction or destination check can still consume a slot. See the [429 contract](api.md#errors).

The release command caps concurrent Uvicorn connections/tasks at 64 and ignores forwarded headers. TLS terminates at the provider. Never authorize from client IP, host, referrer or CORS. Configure upstream abuse controls where available. The budget resets on restart, multiplies with processes and permits one tenant to exhaust it. It does not bound database growth, sign-ups, read traffic or invalid authentication attempts. Review storage, provider usage and account access. Restrict sign-ups or close the demo if abuse cannot be contained. Network policy, provider log redaction and controls under live traffic require separate verification.

## Before public access

Require negative authorization tests, verified signed receiver behavior, destination-policy tests, resource limits and a rehearsed credential revocation procedure. Keep the demo closed if any of these fail. Security findings should use a private channel once configured. Never put live secrets or sensitive reproduction data in public issues.

## References

[Clerk session verification](https://clerk.com/docs/guides/sessions/manual-jwt-verification) · [OWASP tenant isolation](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html) · [OWASP SSRF prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)
