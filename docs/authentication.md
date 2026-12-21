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

![The browser obtains a Clerk token. FastAPI verifies it against the configured issuer before local user resolution and fresh membership checks.](assets/diagrams/authentication-flow.svg)

The [Python integration](https://clerk.com/articles/how-to-add-authentication-to-a-python-backend) and [manual verification guide](https://clerk.com/docs/guides/sessions/manual-jwt-verification) describe bearer verification. Sluice uses PyJWT with cryptography for RS256. The [verifier](../src/sluice/identity/verifier.py) reads the untrusted header only to restrict the algorithm and select a key by ID. It fetches [public keys](https://clerk.com/docs/guides/sessions/signing-keys) only from the configured issuer's `/.well-known/jwks.json` over HTTPS without redirects. Fetching and signature checks precede database access.

Each app caches at most 32 entries from a response of at most 64 KiB. A lock serializes refreshes. An unknown key can trigger rotation after the refresh interval. During cooldown a newly issued key may briefly get 401. On fetch failure a matching unexpired cached key still works. Without a usable key during an outage the response is 503. Expired key sets are never trusted. Removed keys can remain trusted until refresh or expiry.

Require a signed [v2 session](https://clerk.com/docs/guides/sessions/session-tokens) with the exact issuer, a user subject, session ID, valid integer `iat`, `nbf`, `exp` and an exact allowed `azp`. A present session status must be active. Reject pending, impersonated and non-session tokens. Backend-only test tokens lacking `azp` deliberately fail with 401. Checking a JWT locally does not detect a Clerk logout immediately. Membership changes in Sluice take effect independently on the next request.

## Local resolution

The stored provider is the stable label, a colon and the first 32 hex characters of SHA-256 over the configured issuer. This binds the namespace to one issuer even if someone reuses the label. Changing the label or issuer changes identity. Plan an explicit identity migration before such changes. Use verified `sub` as `provider_user_id`. Ignore supplied profile, workspace and organization claims. Never link by email.

[Resolution](../src/sluice/identity/service.py) first reads the identity and user in one transaction. On a miss it inserts a profile and attempts the link with conflict handling only for `uq_auth_identity_provider`. A loser rolls back the entire speculative transaction and reads the committed winner in a new one. Other integrity errors propagate. Repeat calls require no profile fetch or login write. The request session can then start a separate workspace transaction. A failed workspace operation leaves the verified local profile intact.

## Local browser smoke test

Use the [Next.js app](../web/README.md) with the existing Clerk development application. No disposable harness or automatic Clerk provisioning is needed. The [Clerk Next.js quickstart](https://clerk.com/docs/nextjs/getting-started/quickstart) covers the provider. The [Next.js proxy](https://clerk.com/docs/reference/nextjs/clerk-middleware) and protected dashboard layout require a session. The [browser client](../web/src/lib/api.ts) follows Clerk's [cross-origin request flow](https://clerk.com/docs/guides/development/making-requests). It calls `getToken()` for every request, sends the bearer only in the authorization header and rejects redirects.

1. From the Git root run `uv sync --locked`. Check `bash scripts/postgres.sh dev status` and start the development cluster if needed. Keep the generated database settings. Use [local PostgreSQL](contributing.md#local-postgresql) on port 55432. Leave `.env.test` exclusively for disposable PostgreSQL tests.
2. In the Clerk dashboard select the existing **development** instance. Under **API keys** find the Frontend API URL, publishable key and secret key. Use the dev pair from the same instance. Keep both files below private and edit only missing entries. Never paste keys into chat, shell commands or automated test fixtures.
3. In root `.env` set `SLUICE_CLERK_ISSUER` to the HTTPS Frontend API origin without a trailing slash. Choose a stable `SLUICE_CLERK_PROVIDER_NAMESPACE` such as `clerk_dev`. Include `http://localhost:3000` in both `SLUICE_CLERK_AUTHORIZED_PARTIES` and `SLUICE_CORS_ALLOWED_ORIGINS`. Leave the audience unset unless your session includes one.
4. In `web/.env.local` place the publishable key in `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and the secret key in `CLERK_SECRET_KEY`. The secret is for the Next.js server only. Set `NEXT_PUBLIC_API_BASE_URL=http://localhost:8000`. The client defaults to `/v1` and accepts an explicit version path if the backend prefix changes.
5. Clear conflicting exported settings. Confirm local development is the intended target before the forward migration. Run from the root.

   ```bash
   uv run --locked --env-file .env alembic upgrade head
   uv run --locked uvicorn sluice.main:build_app --factory --host localhost --port 8000 --no-access-log
   ```

6. In a second terminal run `cd web`, `npm ci` and `npm run dev`. Restart both servers after configuration changes. Use `http://localhost:3000` consistently. An IP literal produces a different browser origin.
7. In a private browser window visit `/dashboard` while signed out. Follow the sign-in prompt, complete any pending steps and create a workspace with a unique slug if necessary. Open **Workspace** to verify your account and Sluice UUID. Confirm the owner role and refresh to check persistence. Use the avatar menu to sign out and confirm the dashboard asks for sign-in again. Sign back in with the same account and compare the local UUID privately. It should be unchanged.
8. Expected API statuses are `GET /v1/me` 200, `GET /v1/workspaces` 200, `POST /v1/workspaces` 201 and `GET /v1/workspaces` 200 after refresh. Report only status codes and outcomes. Keep tokens, headers, screenshots and network exports private. Signing in creates a persistent development profile and workspace creation writes to that database. Stop both servers with Ctrl+C.

A successful build, signed-out redirect or synthetic JWT test alone cannot establish real Clerk sign-in.
