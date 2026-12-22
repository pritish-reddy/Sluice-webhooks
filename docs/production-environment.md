# Production environment

[Release order](deployment.md) · [Backend settings](../src/sluice/core/config.py) · [Build validation](../web/src/lib/site.ts)

Set values only on the named service. Replace bracketed placeholders privately. Public values can appear in browser requests. Keep internal settings private and store secrets in the provider's secret settings. Never put secrets in Docker builds, Git, terminal output or browser variables. Examples below are suggested release values. See [local defaults](contributing.md#application-settings).

## Railway

Use one API process. The separate migration job only needs production mode and database configuration.

| Variable | Requirement and visibility | Example | Purpose, source and validation |
| --- | --- | --- | --- |
| `PORT` | Injected, public | `8080` | Assigned by Railway. Local image fallback 8000. |
| `RAILWAY_DEPLOYMENT_DRAINING_SECONDS` | Required for rollout, public | `60` | Operator sets the [drain window](https://docs.railway.com/deployments/deployment-teardown) above the 45 s Uvicorn grace period. |
| `SLUICE_ENVIRONMENT` | Required, public | `production` | Image default. Entry script rejects other modes. Set explicitly for migrations. |
| `SLUICE_DEBUG` | Optional, public | `false` | Operator override. Production rejects true. |
| `SLUICE_APP_NAME` | Optional, public | `Sluice` | Nonblank project name. |
| `SLUICE_APP_VERSION` | Optional, public | `0.1.0` | Omit for installed package version. |
| `SLUICE_API_PREFIX` | Optional, public | `/v1` | Keep this version for the current client. |
| `SLUICE_DOCS_ENABLED` | Optional, public | `false` | Production always hides OpenAPI and interactive docs. |
| `SLUICE_CORS_ALLOWED_ORIGINS` | Required, public | `["https://sluice.site"]` | Exact frontend origin. No slash, wildcard, www or preview host. |
| `SLUICE_CLERK_ISSUER` | Required, public | `<production Frontend API HTTPS origin>` | Copy from production Clerk. Match session `iss` exactly without a path or slash. |
| `SLUICE_CLERK_PROVIDER_NAMESPACE` | Required, private | `clerk_prod` | Choose once. 1–17 lowercase letters, digits, underscores or hyphens. Changing it changes identity. |
| `SLUICE_CLERK_AUTHORIZED_PARTIES` | Required, public | `["https://sluice.site"]` | Exact permitted session `azp`, independent of CORS. |
| `SLUICE_CLERK_AUDIENCE` | Conditional, public | `<issued audience>` | Omit unless the Clerk session includes that audience. |
| `SLUICE_CLERK_CLOCK_SKEW` | Optional, public | `5` | Token clock tolerance, 0–60 s. |
| `SLUICE_CLERK_JWKS_TIMEOUT` | Optional, public | `3` | Key fetch deadline, positive through 10 s. |
| `SLUICE_CLERK_JWKS_TTL` | Optional, public | `300` | Key cache lifetime, 30–3600 s. |
| `SLUICE_CLERK_JWKS_REFRESH_INTERVAL` | Optional, public | `10` | Minimum interval between fetches, 1–30 s. |
| `SLUICE_CURSOR_SIGNING_KEY` | Required, secret | `<random key>` | Generate below, at least 32 characters. Rotation invalidates cursors. |
| `SLUICE_WEBHOOK_ENCRYPTION_KEY` | Required, secret | `<Fernet key>` | Generate below. Retain across API versions and backups. |
| `SLUICE_WEBHOOK_DESTINATIONS` | Optional, private | `[]` | Optional allowlist of up to 100 exact HTTPS URLs or hostnames. Empty permits any destination that passes public-HTTPS and DNS checks. Hostname entries allow all paths and ports on that exact host across workspaces. |
| `SLUICE_WEBHOOK_MAX_ENDPOINTS` | Optional, public | `3` | Application endpoint and fan-out cap, 1–50. Counts disabled endpoints. |
| `SLUICE_WEBHOOK_CONCURRENCY` | Optional, public | `2` | Shared concurrent checks and sends, 1–32. |
| `SLUICE_WEBHOOK_REQUESTS_PER_MINUTE` | Optional, public | `30` | Process-wide rolling 60 s limit on publications, tests and replay, 1–600. |
| `SLUICE_WEBHOOK_TIMEOUT` | Optional, public | `5` | Per-send deadline including DNS and response, positive through 15 s. |
| `SLUICE_WEBHOOK_BODY_LIMIT` | Optional, public | `65536` | JSON request and signed envelope cap, 1024–524288 bytes. |
| `SLUICE_WEBHOOK_RESPONSE_LIMIT` | Optional, public | `8192` | Raw receiver read cap, 1–65536 bytes. |

## Supabase PostgreSQL

Set these on Railway and separately in the migration environment with the correct role. Use **Connect** in the confirmed Singapore project for the direct or session host and role format. The operator tested `psql` against PostgreSQL 17.12 via the shared session pooler at port 5432. Verify the application path separately. Preserve any pooler project suffix. Percent-encode username and password separately with a trusted local tool. Never use an online encoder. Exclude URL options, fragments and `sslmode`. No Supabase API keys or Supabase Auth configuration.

| Variable | Requirement and visibility | Example | Purpose, source and validation |
| --- | --- | --- | --- |
| `DATABASE_URL` | Required, secret | `postgresql+asyncpg://<encoded-user>:<encoded-password>@<provider-host>:5432/postgres` | Use the selected provider target and runtime or migration login. Production rejects transaction port 6543. |
| `DATABASE_SSL_MODE` | Required policy, public | `verify-full` | Default. Trusted chain and matching hostname required. |
| `DATABASE_SSL_CA_PEM` | Conditional, private | `<multiline CA certificate>` | When system trust fails, supply the correct provider CA from database SSL settings with real newlines and PEM delimiters. Never a private key. |
| `DATABASE_SSL_CA_FILE` | Alternative, private | `/run/secrets/db-ca.pem` | Trusted runtime file readable by UID 10001. Use at most one CA option. |
| `DATABASE_POOL_SIZE` | Optional, private | `2` | Operator budget for persistent slots, 1–100. |
| `DATABASE_MAX_OVERFLOW` | Optional, private | `1` | Burst slots, 0–100. |
| `DATABASE_POOL_TIMEOUT` | Optional, private | `5` | Checkout wait, positive through 300 s. |
| `DATABASE_POOL_RECYCLE` | Optional, private | `1800` | Recycle on checkout, 1–86400 s. |
| `DATABASE_POOL_PRE_PING` | Optional, private | `true` | Check pooled connections before reuse. |
| `DATABASE_CONNECT_TIMEOUT` | Optional, private | `5` | Driver connection deadline, positive through 300 s. |
| `DATABASE_COMMAND_TIMEOUT` | Optional, private | `15` | Driver statement deadline, positive through 300 s. Review large DDL separately. |
| `DATABASE_READINESS_TIMEOUT` | Optional, private | `3` | Probe including checkout, positive through 30 s. |

## Vercel

Use **Production** scope only. Enable [system environment variables](https://vercel.com/docs/environment-variables/system-environment-variables). Rebuild after changes. Withhold all live keys from previews. Use a reserved API example origin there and leave Clerk unconfigured.

| Variable | Requirement and visibility | Example | Purpose, source and validation |
| --- | --- | --- | --- |
| `VERCEL_ENV` | Injected, public | `production` | Provider build target. Keep system injection enabled. |
| `SITE_URL` | Required, public | `https://sluice.site` | Exact canonical origin for metadata, robots and sitemap. |
| `NEXT_PUBLIC_API_BASE_URL` | Required, public | `<actual Railway HTTPS origin>` | Copy from Railway. Verify the hostname before building. No port, slash, path, query, credentials or fragment. |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Required, public | `<production publishable key>` | Clerk production API Keys, `pk_live_` prefix. Bundled in browser. |
| `CLERK_SECRET_KEY` | Required, secret | `<production server key>` | Same instance, `sk_live_` prefix. Server only. Never export via Next config. |
| `NEXT_PUBLIC_CLERK_KEYLESS_DISABLED` | Fixed, public | `true` | Next config disables automatic provisioning. No operator override. |

## Clerk

Follow the [production instance steps](deployment.md#identity-and-origins). Clerk holds the domain records, sign-in settings and private OAuth credentials. Only Vercel gets the key pair. Railway verifies against the issuer and its public keys. Format checks cannot verify a matching instance. Confirm with an actual production session.

## GitHub Actions

The verification workflow needs no cloud credentials or repository secrets. GitHub sets `CI=true`; the [workflow](../.github/workflows/verify.yml) uses public `NEXT_TELEMETRY_DISABLED=1` and `NEXT_PUBLIC_API_BASE_URL=https://api.example`. The runner generates temporary secret `POSTGRES_PASSWORD` and `DATABASE_URL` values with `PGPORT=55433`, `SLUICE_ENVIRONMENT=test` and `DATABASE_SSL_MODE=disable` on loopback. Image tests generate separate disposable TLS and application keys. The [container publisher](../.github/workflows/publish-image.yml) uses the per-run `GITHUB_TOKEN` with only `contents: read` and `packages: write` for GHCR, plus the `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN` repository secrets for Docker Hub. Keep those registry credentials out of logs and other workflows.

## Local development

Preserve ignored `.env`, `.env.test` and `web/.env.local`. Follow [setup](contributing.md#local-postgresql) and [Clerk development](authentication.md#local-browser-smoke-test). Use development keys, a distinct namespace, `http://localhost:3000` for both browser lists and local `SITE_URL`, and `http://localhost:8000` for the API base. [Backend](../.env.example) and [web](../web/.env.example) templates contain examples only. `SLUICE_API_KEY` is the publisher's private one-time workspace credential, used on its own server outside both deployments.

## Generate and protect secrets

On a trusted operator machine, outside CI, run once in the locked checkout. These commands create private files outside Git without displaying values. Transfer via a trusted secret manager and retain encrypted recovery copies independently of the database.

```bash
set +x
umask 077
uv run --locked python - <<'PY'
from pathlib import Path
from secrets import token_urlsafe
from cryptography.fernet import Fernet

directory = Path.home() / ".config" / "sluice" / "production"
directory.mkdir(parents=True, mode=0o700, exist_ok=False)
for name, value in (
    ("SLUICE_CURSOR_SIGNING_KEY", token_urlsafe(32)),
    ("SLUICE_WEBHOOK_ENCRYPTION_KEY", Fernet.generate_key().decode()),
):
    with (directory / name).open("x") as output:
        output.write(value)
PY
```

Losing the Fernet key makes stored signing secrets unreadable, including restored backups. Recover the matching key before sending. If lost permanently, coordinate replacement endpoint secrets with receivers. Replacing a master key requires a separate, verified re-encryption procedure.
