# MVP deployment

**Operator runbook for [sluice.site](https://sluice.site).** The owner has verified the initial deployment. Use these steps to confirm the exact revisions and settings for a new release. Read the [environment matrix](production-environment.md), [hosting decision](decisions/0004-managed-mvp.md) and [release evidence](operations.md#release-evidence). Record commit, CI URL, providers' deployment IDs, migration head, dates and redacted outcomes.

![Cloudflare provides DNS. Vercel serves Next.js, Clerk authenticates, and the browser calls Railway. Only the backend connects to Supabase PostgreSQL over TLS.](assets/diagrams/deployment-architecture.svg)

## Release boundaries

1. **Verify the candidate.** Start from a clean candidate branch. Run the [contributor checks](contributing.md#verification), [web checks](../web/README.md#verification) and [Docker smoke test](contributing.md#production-image). Review migrations, workflow and dependency changes. Check that no environment files are tracked. Keep provider auto-deploys disconnected during setup.
2. **Publish for review.** Push the candidate branch for review. Inspect [Verify](../.github/workflows/verify.yml) on that exact revision. Open a pull request targeting `main`. Require **Backend and PostgreSQL 17.12**, **Backend and PostgreSQL 18.7**, **Frontend and Chromium** and **Production image** on an up-to-date branch with [branch protection](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches). Block direct pushes and bypass. Require successful checks and review the merged tree. Verify the push workflow on the resulting `main` SHA before promotion.
3. **Control later promotion.** Use native GitHub integrations tracking only protected `main` for production. Enable Railway [Wait for CI](https://docs.railway.com/deployments/github-autodeploys) with required GitHub permissions. Skipped workflows are insufficient. Vercel can [automatically promote production branch builds](https://vercel.com/docs/deployments/promoting-a-deployment). If checks must finish on the exact merge SHA, keep automatic production promotion paused until it passes. Use a staged build if included, otherwise disconnect automatic production deployment and release the checked revision manually. Confirm all four jobs on that commit before reconnecting. Use this fallback whenever branch protection or provider gates are unavailable. Never promote unreviewed previews.
4. **Confirm cost and DNS.** Check current free eligibility, credits, egress, build quotas, compute time, database pauses, backup availability and plan terms. Do not enable billing, paid add-ons or upgrades. Stop hosted promotion if zero additional spend or required network access cannot be maintained. At GoDaddy compare assigned nameservers with the [Cloudflare zone](https://developers.cloudflare.com/dns/zone-setups/full-setup/setup/). Confirm **Active** and compare `dig +short NS sluice.site` from independent resolvers. Preserve unrelated mail and verification records.

The owner’s deployment capture shows Railway reporting a healthy replica. A separate release check still needs the commit, migration head and receiver outcome. [Release evidence](evidence.md#release-evidence)

## Database and schema

5. Confirm the existing Singapore Supabase PostgreSQL 17.12 project is dedicated to this release before any change. The operator reported WSL `psql` connectivity over TLS 1.3 through the shared session pooler on port 5432. This leaves certificate hostname verification, asyncpg behavior, Railway reachability and deployment unverified. Do not create a duplicate project. Use PostgreSQL only. **Before any DDL**, disable the Data API, automatic exposure of new tables and any GraphQL access to application data. Keep `sluice` outside all exposed schemas. Follow [Supabase grants guidance](https://supabase.com/docs/guides/api/securing-your-api). No RLS policies are installed. FastAPI owns workspace authorization.
6. For IPv4 use the reported Singapore shared **session** pooler on 5432. Where IPv6 is reachable prefer the actual [direct endpoint](https://supabase.com/docs/guides/database/connecting-to-postgres) on 5432, especially for migrations. Never use transaction pooling. Require [SSL enforcement](https://supabase.com/docs/guides/platform/ssl-enforcement), hostname verification and the [correct CA](production-environment.md#supabase-postgresql). Test using both identities on the chosen connection paths. If session pooling drops the search path, fails prepared statements or cannot verify TLS, stop. Budget two overlapping processes × (2 persistent + 1 overflow) plus migration and admin headroom against client and server limits.
7. As the database administrator on the new project create two separate logins. The following assumes a fresh project and permission to administer the target roles. Use an encrypted administrative session and interactive `psql` `\password sluice_migrate` and `\password sluice_runtime` prompts to set distinct random passwords. Do not put passwords in query history. If the host requires membership to assign schema ownership, have the project administrator grant the migration role to the administrator only for setup. Never grant it to the runtime.

```sql
CREATE ROLE sluice_migrate LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
CREATE ROLE sluice_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
CREATE SCHEMA sluice AUTHORIZATION sluice_migrate;
REVOKE ALL ON SCHEMA sluice FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA sluice TO sluice_runtime;
```

As `sluice_migrate` set default privileges before creating objects. Run all DDL through that role. Do not grant schema creation to the runtime.

```sql
ALTER DEFAULT PRIVILEGES REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated, service_role;
```

## Identity and origins

8. In the existing Clerk application select **Development → Create production instance**. Follow the [production guide](https://clerk.com/docs/guides/development/deployment/production) for `sluice.site`. Review allowed login methods and create dedicated OAuth credentials and exact callback URLs from each provider if using social sign-in. Disable providers without credentials. Add only Clerk's generated DNS records to Cloudflare. Keep verification CNAMEs DNS-only. Confirm verification and certificate issuance.
9. Use `/sign-in` and `/sign-up` on the apex, `/dashboard` as fallback after sign-in and sign-up, and `/` after sign-out. Restrict redirects and parties to the apex. Copy the production key pair to Vercel only. Copy the exact Frontend API issuer to Railway, choose a new stable namespace and set both browser lists per the [matrix](production-environment.md#railway). Check [session v2 claims](authentication.md#trust-and-rotation). Never infer the issuer from the domain.

## Railway and migration

10. Create an empty service before attaching source. Use the repository root `/` and [automatic Dockerfile selection](https://docs.railway.com/builds/dockerfiles). Leave build, start and pre-deploy command overrides empty. The [image](../Dockerfile) runs [one factory process](../scripts/serve.sh) as UID 10001 on `0.0.0.0:$PORT`. Configure [healthchecks](https://docs.railway.com/deployments/healthchecks) on `/ready` with 120 s startup timeout, [On Failure](https://docs.railway.com/deployments/restart-policy) with up to three restarts and 60 s drain. Set production variables including only the runtime database login and empty destinations. Use service settings because [legacy config files are deprecated](https://docs.railway.com/config-as-code/reference).
11. Confirm [outbound eligibility](https://docs.railway.com/pricing/free-plan) on the actual account. Limited trials can restrict egress. Prove connectivity from Railway to PostgreSQL on 5432, Clerk JWKS on HTTPS and the approved receiver on 443 before enabling sends. Check IPv6 routing and any source IP restrictions. Never disable certificate checks or loosen destination approval to work around egress.
12. **Migrate once per release.** Freeze deployments and assign one operator. Confirm the actual project, role, base revision and verified backup in an isolated restore. If managed backups are unavailable, prepare an encrypted logical export with the matching PostgreSQL tools and test it privately. Retain the separate Fernet key. For initial empty setup record the absence of existing data and revision. Stop on unexpected objects. The default manual procedure uses a clean shell at the verified SHA and private process variables supplied by a secret manager. Set only `SLUICE_ENVIRONMENT=production`, the migration `DATABASE_URL` and database TLS settings. Alembic does not load local dotenv files.

```bash
uv sync --locked
uv run --locked alembic heads
uv run --locked alembic current
# Continue only after confirming the expected starting revision and sole head 0002.
uv run --locked alembic upgrade head
uv run --locked alembic current --check-heads
uv run --locked alembic check
```

Production online migrations require the private schema. A PostgreSQL transaction advisory lock refuses concurrent migration commands. On contention or failure stop, verify rollback and inspect `current` before a reviewed retry. A [Railway pre-deploy command](https://docs.railway.com/deployments/pre-deploy-command) is an alternative only in a separately isolated release context with migration-only credentials. Use one procedure per release. Never give the API the migration password.

13. Before traffic, as the owner review all tables, then apply these grants on the dedicated schema after migration. Repeat for new objects. Current ORM writes require delete on subscriptions only.

```sql
REVOKE ALL ON ALL TABLES IN SCHEMA sluice FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA sluice FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA sluice TO sluice_runtime;
REVOKE ALL ON sluice.alembic_version FROM sluice_runtime;
GRANT DELETE ON sluice.endpoint_subscriptions TO sluice_runtime;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA sluice TO sluice_runtime;

SELECT rolname, has_schema_privilege(rolname, 'sluice', 'USAGE') AS access,
       has_schema_privilege(rolname, 'sluice', 'CREATE') AS ddl,
       EXISTS (SELECT FROM pg_tables WHERE schemaname = 'sluice'
               AND has_table_privilege(rolname, format('sluice.%I', tablename),
                                       'SELECT,INSERT,UPDATE,DELETE')) AS table_access
FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','sluice_runtime');
```

Expect false in all columns for API roles and true, false, true for runtime. Verify denied reads under both API roles and confirm Data API remains disabled. Review inherited and default grants on anomalies. Test runtime access with synthetic data. End the migration session and remove its credentials from the shell.

14. Connect the verified GitHub revision. Confirm build and deployment logs, create a Railway-generated [public HTTPS domain](https://docs.railway.com/networking/public-networking) and copy its exact origin as `NEXT_PUBLIC_API_BASE_URL`. With that public variable set locally check the following.

```bash
curl -i "$NEXT_PUBLIC_API_BASE_URL/health"
curl -i "$NEXT_PUBLIC_API_BASE_URL/ready"
curl -i "$NEXT_PUBLIC_API_BASE_URL/v1/me"
curl -i "$NEXT_PUBLIC_API_BASE_URL/openapi.json"
curl -i -X OPTIONS "$NEXT_PUBLIC_API_BASE_URL/v1/me" -H 'Origin: https://sluice.site' \
  -H 'Access-Control-Request-Method: GET' -H 'Access-Control-Request-Headers: authorization'
```

Expect 200, 200, 401, 404 and a preflight allowing only the apex. Repeat with a reserved foreign origin and require denial. Health is process-only. Readiness proves SQL connectivity only. Verify revision and role permissions separately.

## Public web origin

15. Import the same GitHub repository into Vercel. Select [root directory](https://vercel.com/docs/monorepos) `web/`, Next.js preset, [Node 26.x](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions), `npm ci`, `npm run build` and default output. Use protected `main` and the [production variables](production-environment.md#vercel). Check that the build uses the verified SHA. Inspect rendered endpoints and browser assets for localhost fallbacks or server credentials.
16. [Attach both domains](https://vercel.com/docs/domains/working-with-domains/add-a-domain). Assign `sluice.site` to Production. Set a permanent Vercel redirect from `www.sluice.site` to the apex preserving paths and queries. In Cloudflare use only Vercel's actual suggested records, DNS-only initially. Verify both provider-managed certificates, `curl -I https://sluice.site` and `curl -I 'https://www.sluice.site/docs?check=1'`. Confirm a single permanent redirect to the apex, no loops and correct canonical, share image, sitemap and robots URLs.

## Promotion and rollback

17. In a fresh browser verify sign-in, profile, workspace creation, ownership after refresh and sign-out protection. Repeat sign-in and verify the same local UUID. Use an independent account for foreign workspace denial. Never store real session headers in evidence.
18. With a controlled HTTPS receiver, first test rejected private and reserved destinations. The default empty allowlist accepts any public HTTPS hostname; configure exact URLs or hostnames to restrict egress across all workspaces. A hostname entry accepts any path and port on that exact host. Redeploy and run the [signed receiver checks](webhooks.md#verification-sequence) with synthetic data. Verify a 204, a deliberate 503 and a timeout. Check the downstream inbox before replay. As owner replay only the eligible failed delivery, then verify a second attempt, unchanged ID and body, new signature and one receiver effect. Confirm publisher key revocation and restore the intended allowlist after testing.
19. Match `X-Request-ID` to one structured completion log per request. Inspect provider logs for sensitive values, test rate limiting in isolation and record redacted results. Never attach private payloads or keys.
20. Rehearse [recovery](operations.md#deploy-and-roll-back). Stop on failed checks. Use [Vercel rollback](https://vercel.com/docs/deployments/rollback-production-deployment) and the prior compatible [Railway revision](https://docs.railway.com/deployments/reference) if retained, otherwise rebuild the verified Git revision with matching configuration. Rollback cannot undo database writes or remote effects. Prefer forward repairs and reconcile interrupted work before resuming traffic.

## Container image publication

After [Verify](../.github/workflows/verify.yml) passes for the commit referenced by a release tag, the [publisher workflow](../.github/workflows/publish-image.yml) builds one Linux AMD64 image and publishes it to GHCR and Docker Hub. Each registry gets the version tag and source commit SHA; `latest` is updated only for the current stable release. Publishing an image does not deploy the application or run migrations.

The `v0.1.0` release predates this workflow, so publish it once with **Actions → Publish container image → Run workflow**, selecting tag `v0.1.0` and enabling `update_latest`. Future published releases trigger the workflow automatically, so publish a release only after its tagged commit has a passing Verify run. After the first image is pushed, make sure the GHCR package and Docker Hub repository are **Public**, then verify the documented `docker pull` commands in the [repository README](../README.md#try-it-yourself).
