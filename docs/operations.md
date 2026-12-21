# Operating the service

[Documentation](README.md) / **Operations** · Service runbook

The operator reports the direct MVP deployed at [sluice.site](https://sluice.site). Use the [deployment runbook](deployment.md) to identify the active revisions and the [verification record](testing.md#production-cleanup) to check what was exercised in isolation. A green CI run does not identify the production build.

## Local database outage

This drill targets only the [disposable test cluster](contributing.md#local-postgresql). Use a free loopback port. If you already have your own Sluice API on port 8000, stop it first or adjust the commands below. Use a shell without exported database overrides so the generated test settings select port 55433. Keep the same Uvicorn process running throughout.

```bash
bash scripts/postgres.sh test start
SLUICE_CORS_ALLOWED_ORIGINS=https://dashboard.example \
  uv run --locked --env-file .env.test uvicorn sluice.app:create_app --factory --host 127.0.0.1 --port 8000 --no-access-log
```

Confirm the isolated test cluster has no other users. In a second terminal, run the following pair before stopping PostgreSQL, after `bash scripts/postgres.sh test stop` and again after `bash scripts/postgres.sh test start`.

```bash
curl -sS -w ' HTTP %{http_code} in %{time_total}s\n' http://127.0.0.1:8000/health
curl -i -sS -H 'Origin: https://dashboard.example' -w ' HTTP %{http_code} in %{time_total}s\n' http://127.0.0.1:8000/ready
```

| Local 06F observation, PostgreSQL 18.7 | Liveness | Readiness | Readiness elapsed |
| --- | --- | --- | --- |
| Healthy | 200 | 200 | 51.418 ms |
| Test cluster stopped | 200 | 503 | 45.103 ms |
| Restored, same API process | 200 | 200 | 53.189 ms |

These timings are individual observations. The [503 body](api.md#database-readiness) contained only the expected probe fields and a request ID matching the exposed header. The configured origin received CORS headers throughout. The next readiness check succeeded in 47.512 ms.

Always restore the original test cluster state, including on failure. Stop Uvicorn with Ctrl+C. Confirm shutdown, check for leftover sessions and run the [migration checks](contributing.md#database-migrations). The drill left zero test clients and revision `0001` intact. Deployment and backup restoration remain pending.

## Direct delivery incidents

Inspect the scoped [delivery and attempt records](api.md#history-and-overview). Check the receiver using the logical delivery UUID before any replay, especially after timeouts. An unknown outcome may already have produced a remote effect. Only owners may replay failed or unknown deliveries. Processing or pending work after a crash needs operator investigation. There is no automatic reclaim. Disable an unsafe endpoint, remove approval and restart all processes. Reconcile requests already in flight. Never log signing material, bodies or authorization headers.

## Diagnose an incident

| Signal | First check | Safe action | Verify recovery |
| --- | --- | --- | --- |
| Health fails | Process and startup logs | Stop rollout and inspect configuration | Process responds consistently |
| Health passes, readiness fails | Database reachability, pool waits and migration revision | Keep traffic away from unready instances | Readiness returns 200 after connectivity is restored |
| Receiver timeouts rise | Attempts by destination and tenant | Limit affected traffic and reconcile ambiguous sends | Healthy tenants remain responsive |
| Queue depth grows after the worker milestone | Oldest item, worker claims and error categories | Restore worker capacity within the database connection budget | Oldest age falls and counts reconcile |
| Possible tenant exposure | Affected workspace, resource and request IDs | Stop affected access and outbound traffic, preserve redacted evidence | Reproduce and fix the isolation failure before reopening |
| Credential exposed | Credential type and use history | Revoke or rotate, then remove exposure | Old credential fails and the replacement works |

## Release troubleshooting

Use the [environment matrix](production-environment.md) to check names and scopes without printing values. Record provider deployment IDs, status codes and request IDs only.

| Symptom | Check and response |
| --- | --- |
| Image build or start fails | Check repository root, pinned registry availability, lock consistency, non-editable package import, UID permissions and dynamic port. Rebuild locally and run the [image test](contributing.md#production-image). Avoid startup overrides. |
| Missing configuration | Check variable names on the correct service and environment. Verify all three Clerk settings, exact apex, independent signing keys and JSON arrays. Restart API or rebuild web after changes. |
| Database connection fails | Verify direct IPv6 or session IPv4 reachability, provider user suffix and percent encoding. Remove URL options. Match CA bundle and DNS hostname. Test both roles. Never turn off TLS. |
| Pool exhausted | Compare checkouts, waiting requests, database limits, migration sessions and rolling overlap. Reduce parallel work first. Check slow transactions and release idle clients. |
| Migration fails | Stop rollout. Confirm target, schema owner, lock holder, default privileges, migration head and rollback state. Let an active job finish. Never force a stamp to mask drift. |
| Railway cannot reach dependencies | Verify account egress, address family and 5432 or 443 connectivity from the service. Keep traffic closed until restrictions are resolved within budget. |
| 401, verification 503 or browser CORS error | Compare production issuer and key pair, JWKS access, session times and allowed party. Check preflight from the exact apex separately. Never paste a token into diagnostics. |
| Domain or certificate pending | Compare registrar delegation, authoritative DNS answers, Cloudflare status, provider CNAMEs, proxy status and TTL. Wait for validation before switching traffic. |
| Incorrect Vercel links or failed build | Check `web/` root, Node 26.x, lockfile, system environment injection and production-scoped variables. Verify build SHA and rebuild after correcting public values. |
| Failed webhook | Review approval, current URL versus frozen destination, public DNS, egress, receiver TLS, signature key version, response code and elapsed time. Respect 429. Reconcile the inbox before owner replay. |

## Deploy and roll back

1. Confirm the target environment, migration compatibility, last known good artifact, backup and rollback owner. Verify spending limits, credit expiry and teardown steps before provisioning.
2. Test on an isolated environment. Migrate once with a dedicated job. Prevent application replicas from racing to migrate.
3. Confirm health, readiness, a protected route, a denied cross-workspace request and one approved synthetic delivery.
4. Stop rollout if any required check fails. Restore a known compatible release. Do not blindly downgrade a schema with production data.
5. For recovery, restore to an isolated database with outbound traffic blocked. Verify migration revision, record counts and sample relationships. Reconcile unfinished attempts before enabling delivery to avoid unintended replay.

## Release evidence

| Gate | Required record | Current state |
| --- | --- | --- |
| Local foundation | Revision, migration head and test output | [Day 01 verified locally](progress.md#local-evidence) |
| Authentication and isolation | Real Clerk smoke test and negative authorization cases | [Passed locally](progress.md#day-01-acceptance) |
| Direct backend | P04–P08 and P11, isolated receiver | [Verified locally](testing.md#direct-delivery-checks) |
| Release preparation | Locked checks, migration and image rehearsals | [Local matrix and all four hosted jobs passed](testing.md#production-cleanup) at `d49f5bd` |
| Supabase connectivity | WSL `psql`, shared session pooler 5432, TLS 1.3 | Operator reported PostgreSQL 17.12 in Singapore. Railway, asyncpg and certificate checks on that endpoint pending |
| Hosted MVP | Sign-in, migration head, runtime privileges, readiness, DNS and controlled receiver | [Owner-reported smoke checks](evidence.md#release-evidence). Confirm the live revision for each release. |
| Reliability | Timeout drill and recovery reconciliation | Pending |
| Performance | [Comparable runs](benchmarks.md) and resource usage | Pending |
| Restore and rollback | Tested procedure, elapsed time and outstanding risks | Pending |

Do not release unrestricted outbound traffic, enable a new replay path or claim availability based on a passing health probe.
