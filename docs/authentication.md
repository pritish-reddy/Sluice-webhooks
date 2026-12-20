# Dashboard authentication

[API](api.md) · [Local setup](contributing.md) · [Identity decision](decisions/0003-optional-contact-email.md)

## Clerk settings

Use the Clerk dashboard for the **same instance** throughout. Copy the HTTPS Frontend API origin as the issuer. Configure the first three variables together in the backend environment or private local `.env`. Production API creation requires them. With all three absent, development and test probes work, missing credentials return 401 and a presented bearer cannot be verified (503). No Clerk secret key or local bypass is used.

| Variable | Value |
| --- | --- |
| `SLUICE_CLERK_ISSUER` | Canonical HTTPS origin without a trailing slash, path or query |
| `SLUICE_CLERK_PROVIDER_NAMESPACE` | Stable label of 1–17 lowercase ASCII letters, digits, underscores or hyphens |
| `SLUICE_CLERK_AUTHORIZED_PARTIES` | Nonempty JSON array or comma-separated exact browser origins, HTTPS in production. Configure [CORS](http-infrastructure.md#cors) separately. |
| `SLUICE_CLERK_AUDIENCE` | Optional expected audience. When set, issue the matching `aud` on the session token. |
| `SLUICE_CLERK_CLOCK_SKEW` | 5 seconds by default, range 0–60 |
| `SLUICE_CLERK_JWKS_TIMEOUT` | 3 seconds per fetch, positive and at most 10 |
| `SLUICE_CLERK_JWKS_TTL` | 300 seconds per successful key set, range 30–3600 |
| `SLUICE_CLERK_JWKS_REFRESH_INTERVAL` | Minimum 10 seconds between refreshes by default, range 1–30 |

## Trust and rotation

The [Python integration](https://clerk.com/articles/how-to-add-authentication-to-a-python-backend) and [manual verification guide](https://clerk.com/docs/guides/sessions/manual-jwt-verification) describe bearer verification. Sluice uses PyJWT with cryptography for RS256. The [verifier](../src/sluice/identity/verifier.py) reads the untrusted header only to restrict the algorithm and select a key by ID. It fetches [public keys](https://clerk.com/docs/guides/sessions/signing-keys) only from the configured issuer's `/.well-known/jwks.json` over HTTPS without redirects. Fetching and signature checks precede database access.

Each app caches at most 32 entries from a response of at most 64 KiB. A lock serializes refreshes. An unknown key can trigger rotation after the refresh interval. During cooldown a newly issued key may briefly get 401. On fetch failure a matching unexpired cached key still works. Without a usable key during an outage the response is 503. Expired key sets are never trusted. Removed keys can remain trusted until refresh or expiry.

Require a signed [v2 session](https://clerk.com/docs/guides/sessions/session-tokens) with the exact issuer, a user subject, session ID, valid integer `iat`, `nbf`, `exp` and an exact allowed `azp`. A present session status must be active. Reject pending, impersonated and non-session tokens. Backend-only test tokens lacking `azp` deliberately fail with 401. Checking a JWT locally does not detect a Clerk logout immediately. Membership changes in Sluice take effect independently on the next request.

## Local resolution

The stored provider is the stable label, a colon and the first 32 hex characters of SHA-256 over the configured issuer. This binds the namespace to one issuer even if someone reuses the label. Changing the label or issuer changes identity. Plan an explicit identity migration before such changes. Use verified `sub` as `provider_user_id`. Ignore supplied profile, workspace and organization claims. Never link by email.

[Resolution](../src/sluice/identity/service.py) first reads the identity and user in one transaction. On a miss it inserts a profile and attempts the link with conflict handling only for `uq_auth_identity_provider`. A loser rolls back the entire speculative transaction and reads the committed winner in a new one. Other integrity errors propagate. Repeat calls require no profile fetch or login write. The request session can then start a separate workspace transaction. A failed workspace operation leaves the verified local profile intact.

## Local browser smoke test

Use a development instance with a test account and the standard development domain. The [JavaScript quickstart](https://clerk.com/docs/js-frontend/getting-started/quickstart) supplies the browser integration. This check writes a local profile on first access and a new workspace each time you run it.

1. Run `uv sync --locked` and `bash scripts/postgres.sh dev start`. Confirm the private `.env` targets local `sluice_dev` on port 55432. Clear inherited database, Sluice and uv environment-file overrides. Keep the generated database settings.
2. Add the following to `.env`, substituting the development Frontend API origin. Keep the default CORS origins or include the exact loopback origin below. Leave audience unset unless configured in Clerk.

   ```dotenv
   SLUICE_CLERK_ISSUER=https://your-instance.clerk.accounts.dev
   SLUICE_CLERK_PROVIDER_NAMESPACE=clerk_dev
   SLUICE_CLERK_AUTHORIZED_PARTIES=http://127.0.0.1:3000
   ```

3. From the root, apply pending forward migrations to local development and start the API.

   ```bash
   uv run --locked --env-file .env alembic upgrade head
   uv run --locked uvicorn sluice.main:build_app --factory --host 127.0.0.1 --port 8000 --no-access-log
   ```

4. In a second terminal run `uv run --locked python scripts/clerk_smoke.py`. Enter the matching **publishable** development key at the hidden prompt. Keep credentials out of shell history, chat and source control.
5. Open `http://127.0.0.1:3000/` in a private browser window. Sign in and finish any pending session tasks. Click the smoke button. Expect `GET /v1/me` 200, `POST /v1/workspaces` 201 and `GET /v1/workspaces` 200 with the new owner workspace. Record statuses only. The page obtains a session token in memory for each request and sends it only in the authorization header.
6. Close the private window and stop both processes with Ctrl+C. The harness serves only its own page on loopback. Automated signing fixtures and a syntax check cannot establish real Clerk success.
