# Security model

[Documentation](README.md) / **Engineering** · Proposed controls

The sensitive boundary is the path from a workspace credential to an outbound network request. An attacker who can select another recipient or an unapproved URL could cause a disclosure even when authentication succeeds.

## Database credentials and TLS

**Implemented locally.** Keep database URLs in ignored files or inject them through the environment. The [local helper](../scripts/postgres.sh) creates independent random credentials with private file permissions, loopback-only listeners, peer authentication on private sockets and SCRAM password authentication over TCP. Leave the test cluster isolated from development. Never commit or log connection strings, raw settings, exception payloads or private CA material.

`Settings` treats `DATABASE_URL` as a secret and masks it before model validation errors are captured. SQLAlchemy echo is off and statement parameters are hidden. The public readiness response contains no driver diagnostics. Encode reserved characters in the username and password. URL parameters are rejected so they cannot override TLS, timeouts or the target host.

The default `verify-full` mode passes a [Python client SSL context](https://docs.python.org/3/library/ssl.html#ssl.create_default_context) to [asyncpg](https://magicstack.github.io/asyncpg/current/api/index.html). It verifies the certificate chain and hostname with system trust or `DATABASE_SSL_CA_FILE`. Only non-production loopback connections may explicitly disable TLS. A CA file with disabled TLS is invalid.

For a future managed database, inject `DATABASE_URL` using the deployed environment, set `SLUICE_ENVIRONMENT=production` and `DATABASE_SSL_MODE=verify-full`, use the provider's DNS endpoint and mount the trusted CA bundle when required. Follow [Amazon RDS certificate guidance](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/PostgreSQL.Concepts.General.SSL.html) for RDS. Certificate verification was exercised locally. No RDS connection or cloud secret integration has been verified.

## HTTP boundaries

**Implemented locally.** Use a server-generated request ID for correlation. [CORS](http-infrastructure.md#cors) defaults to an empty browser allowlist outside development. Production accepts explicit HTTPS origins only. Always check identity and membership independently, including for requests without an Origin header.

Use only reviewed public error fields. Log a route template and exception type without raw URLs, exception messages, tracebacks, headers, bodies, secrets or SQL parameters. The documented Uvicorn commands disable access logs to avoid recording query strings. Propagated stream failures can still reach server error logging. Review server and proxy redaction separately before deployment.

## Human and machine access

| Operation | Workspace owner | Member | Publisher key |
| --- | --- | --- | --- |
| Read workspace and members | Yes | Yes | No |
| Manage credentials | Yes | No | No |
| Manage applications and approved endpoints | Yes | Yes | No |
| Publish business events | Through backend credential | Through backend credential | Own workspace |
| Inspect delivery history | Yes | Yes | No by default |
| Request replay when available | Yes | No | No |

A signed-in user may create a workspace and becomes its owner. Current membership controls workspace actions. These are proposed least-privilege defaults. Expanding machine access requires an explicit permission contract.

## Authentication

- Use a maintained verifier with a trusted Clerk issuer and its configured public keys. Validate the signature, permitted algorithm, issuer, subject, token lifetime and authorized frontend origin. Enforce the expected audience if configured. Handle missing claims under a documented policy.
- Bound key refresh work on unknown key IDs. If trust cannot be established, fail closed. Keep verification keys and authorization decisions separate. Local verification alone cannot promise instant session revocation.
- Bind `provider` to the configured issuer namespace and `provider_user_id` to the verified subject. Leave [contact email](decisions/0003-optional-contact-email.md) absent until a trusted source supplies it.
- Issue high-entropy machine credentials. Return the secret once. Store a verification digest, reject revoked or expired credentials and never authorize from the display prefix.
- Keep endpoint signing keys encrypted under separately managed key material. Limit access to the transport component. Redact credentials, raw headers, payloads and receiver responses.

## Authorization

A workspace ID from a path or header selects a candidate. Check its membership on each request. Scope resource queries before returning any data. Include list filters, counts, pagination, nested resources, exports and mutations. Return 404 for resources outside visible scope and 403 for insufficient permission in a visible workspace.

Exercise two users on reused database connections. A context set for the previous transaction cannot be trusted. Test two recipients in the same workspace separately.

## Outbound requests

The initial public demo permits only operator-controlled HTTPS destinations and synthetic payloads. Apply the same restrictions to tests, ordinary sends, retries and replay.

- Validate destinations on registration and at transmission. Disable automatic redirects. Enforce the destination policy on the actual connection and restrict network egress.
- Reject embedded credentials, private or reserved destinations, unapproved ports and changes that bypass the allowlist. Keep test-only network access isolated.
- Bound input size, endpoint count, concurrent sends, response reads, connection waits and elapsed time. Separate receiver credentials and cookies.
- Disable an unsafe target immediately. Preserve destination history for review without exposing secret URL components.

## Before public access

Require negative authorization tests, verified signed receiver behavior, destination-policy tests, resource limits and a rehearsed credential revocation procedure. Keep the demo closed if any of these fail. Security findings should use a private channel once configured. Never put live secrets or sensitive reproduction data in public issues.

## References

[Clerk session verification](https://clerk.com/docs/guides/sessions/manual-jwt-verification) · [OWASP tenant isolation](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html) · [OWASP SSRF prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)
