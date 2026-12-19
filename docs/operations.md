# Operating the service

[Documentation](README.md) / **Operations** · Pre-deployment runbook

No production environment or public URL has been verified. This runbook describes the checks an operator should perform before the first release. Record actual deployment commands, service names and recovery times when infrastructure exists.

## Diagnose an incident

| Signal | First check | Safe action | Verify recovery |
| --- | --- | --- | --- |
| Health fails | Process and startup logs | Stop rollout and inspect configuration | Process responds consistently |
| Health passes, readiness fails | Database reachability, pool waits and migration revision | Keep traffic away from unready instances | Readiness returns 200 after connectivity is restored |
| Receiver timeouts rise | Attempts by destination and tenant | Limit affected traffic and reconcile ambiguous sends | Healthy tenants remain responsive |
| Queue depth grows | Oldest item, worker claims and error categories | Restore worker capacity within the database connection budget | Oldest age falls and counts reconcile |
| Possible tenant exposure | Affected workspace, resource and request IDs | Stop affected access and outbound traffic, preserve redacted evidence | Reproduce and fix the isolation failure before reopening |
| Credential exposed | Credential type and use history | Revoke or rotate, then remove exposure | Old credential fails and the replacement works |

## Deploy and roll back

1. Confirm the target environment, migration compatibility, last known good artifact, backup and rollback owner. Verify spending limits, credit expiry and teardown steps before provisioning.
2. Test on an isolated environment. Migrate once with a dedicated job. Prevent application replicas from racing to migrate.
3. Confirm health, readiness, a protected route, a denied cross-workspace request and one approved synthetic delivery.
4. Stop rollout if any required check fails. Use a known compatible image. Do not blindly downgrade a schema with production data.
5. For recovery, restore to an isolated database with outbound traffic blocked. Verify migration revision, record counts and sample relationships. Reconcile unfinished attempts before enabling delivery to avoid unintended replay.

## Release evidence

| Gate | Required record | Current state |
| --- | --- | --- |
| Local foundation | Revision, migration head and test output | Pending |
| Authentication and isolation | Real Clerk smoke test and negative authorization cases | Pending |
| Hosted demo | Approved destinations, limits and deployment smoke results | Pending |
| Reliability | Timeout drill and recovery reconciliation | Pending |
| Performance | [Comparable runs](benchmarks.md) and resource usage | Pending |
| Restore and rollback | Tested procedure, elapsed time and outstanding risks | Pending |

Do not release unrestricted outbound traffic, enable a new replay path or claim availability based on a passing health probe.
