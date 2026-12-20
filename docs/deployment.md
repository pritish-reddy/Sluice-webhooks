# MVP deployment

**Planned and unverified.** [ADR 004](decisions/0004-managed-mvp.md) records the hosting decision. [Local evidence](progress.md) covers WSL and the Clerk development instance only. No hosted URL, CI run, restore or production Clerk session has been verified.

```mermaid
flowchart LR
    B[Browser] -->|HTTPS| V[Next.js on Vercel]
    B -->|Sign in| C[Clerk]
    B -->|Session bearer over HTTPS| R[FastAPI on Railway]
    R -->|Public signing keys| C
    R -->|SQLAlchemy and asyncpg over TLS| P[(Supabase PostgreSQL)]
    M[One Alembic migration job] -->|DDL over TLS| P
```

## Release boundaries

Use one public GitHub repository and one reviewed commit for each release. Keep the root Python project and the independent npm lockfile in `web/`.

| Owner | Build and runtime | Configuration |
| --- | --- | --- |
| GitHub Actions | Run [backend checks](contributing.md#verification) at the root and [frontend checks](../web/README.md#verification) in `web/`. Require both before promotion. | Synthetic signing keys and a disposable PostgreSQL cluster only. No production secrets on pull requests. |
| Vercel | Select [project root](https://vercel.com/docs/monorepos) `web/`. Run `npm ci` and `npm run build`. | Public build values `NEXT_PUBLIC_API_BASE_URL` and `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`. Keep `CLERK_SECRET_KEY` on the Next.js server. Rebuild when public values change. |
| Railway | Build from the repository root with pinned Python and `uv sync --locked --no-dev`. Start the Uvicorn factory below. | [Application and database settings](contributing.md#application-settings), production Clerk issuer, stable namespace, authorized parties and optional audience. Share one random `SLUICE_CURSOR_SIGNING_KEY` across processes. |
| Migration operator | Run one serialized release job from the same backend revision. | Separate migration role and scoped `DATABASE_URL`. Runtime role needs only application data and sequence access. |

The [GitHub Actions security guide](https://docs.github.com/en/actions/reference/security/secure-use) informs the planned read-only repository permissions and action pinning. Keep real credentials in the owning service's secret settings. Exclude them from artifacts and logs. Rotate exposed values and verify the old ones fail. Never give preview deployments production database access.

Proposed start command using [Railway's injected port](https://docs.railway.com/networking/troubleshooting/application-failed-to-respond) in a shell with the installed environment active:

```bash
uvicorn sluice.main:build_app --factory --host 0.0.0.0 --port "$PORT" --no-access-log
```

## Identity and origins

Use the existing Clerk development instance locally. Configure a separate [production instance](https://clerk.com/docs/guides/development/deployment/production) and verify its domain and redirect settings before release. Use the matching production key pair on Vercel and the exact HTTPS Frontend API issuer on Railway. Keep one stable namespace per issuer. Follow [the verification contract](authentication.md).

Set `SLUICE_ENVIRONMENT=production` and disable debug. Require HTTPS for both services. Set the public API base to the API origin. Include the exact **frontend** origin in both `SLUICE_CORS_ALLOWED_ORIGINS` and `SLUICE_CLERK_AUTHORIZED_PARTIES`. Test preflight and authenticated requests separately. Avoid wildcard preview domains. Choose final domains before configuring DNS, certificates and redirects. Cloudflare DNS is optional.

### Public web origin

Set `SITE_URL` to the confirmed HTTPS frontend origin at build time for the sitemap, canonical guide URLs and Open Graph metadata. Keep `NEXT_PUBLIC_API_BASE_URL` pointed at the approved FastAPI origin. Verify that only public pages appear in the sitemap and private routes require Clerk. Check the pre-rendered [guides](frontend.md#route-ownership) against the release API before production disables schema discovery. Use synthetic examples and inspect the built client for unintended server credentials.

## Database and schema

Supabase supplies PostgreSQL only. The browser has no database credentials or Supabase SDK. FastAPI verifies each session and authorizes every workspace query.

- Before applying migrations, disable the unused Data API and inspect exposed schemas and grants. Ensure anonymous and authenticated API roles cannot read or mutate Sluice tables. Verify denial independently. The schema uses application authorization and has no RLS policies. Review [Supabase Data API security](https://supabase.com/docs/guides/api/securing-your-api) before any change to exposure.
- Prefer a [direct connection](https://supabase.com/docs/guides/database/connecting-to-postgres) for migrations and the persistent API. Check network reachability first. If IPv4 requires session pooling, verify TLS, prepared statements and migration behavior on that path. Transaction pooling has not been qualified.
- Use the provider DNS name, a `postgresql+asyncpg` URL without query options, `DATABASE_SSL_MODE=verify-full` and a trusted CA via `DATABASE_SSL_CA_FILE` when necessary. Verify hostname and trust failures before promotion.
- Budget peak simultaneous processes, including rolling deployments, times `DATABASE_POOL_SIZE + DATABASE_MAX_OVERFLOW`. Reserve migration and operations capacity. Check both client and server limits against the selected [connection plan](https://supabase.com/docs/guides/database/connecting-to-postgres/pooling-and-limits).
- Confirm the target, compatible prior revision and restorable backup. A [Railway pre-deploy command](https://docs.railway.com/deployments/pre-deploy-command) is an option if credentials can be isolated. Run `alembic current`, `alembic heads`, then `alembic upgrade head` once and verify `current` and `check`. Stop on mismatch or failure. Keep DDL out of application startup.

## Promotion and rollback

- [ ] Verify runtime compatibility, regional latency, spending limits and recovery ownership. Check current quotas, inactivity pauses, cold starts, credit expiry, build limits, backup retention and egress. Free allowances can change or run out.
- [ ] Record commit, lockfiles, CI results and migration head. Verify production secrets are absent from browser assets and logs.
- [ ] Confirm TLS, database isolation, pool limits, Data API denial and reversible application rollout in staging.
- [ ] Verify `/health`, `/ready`, hidden docs, allowed and denied origins, request IDs, real sign-in, workspace creation, persistence, cross-tenant denial and sign-out. Repeat on the release domains.
- [ ] Before enabling delivery, verify destination controls and one controlled synthetic receiver. Keep `SLUICE_WEBHOOK_DESTINATIONS` empty until destinations and network egress controls are approved. Supply the same private `SLUICE_WEBHOOK_ENCRYPTION_KEY` on every API instance. Test decryption after restoring a backup. See [limits and key management](contributing.md#webhook-configuration).

If a gate fails, halt promotion. Restore the prior compatible web and API revisions together. Prefer a forward schema repair when writes have occurred. Never run the disposable downgrade drill against shared data. Follow the [isolated recovery procedure](operations.md#deploy-and-roll-back) and repeat smoke checks before restoring traffic.
