# Verification plan

[Documentation](README.md) / **Quality** · Package smoke test available

## Local tests

Run `uv run --locked pytest -q` after [setup](contributing.md#set-up-a-checkout). The [smoke test](../tests/unit/test_package.py) imports `sluice` and compares the installed distribution version with `pyproject.toml`. It runs without external services.

pytest discovers tests under `tests/` using importlib mode. Unknown markers and configuration keys are errors. pytest-asyncio automatically runs async tests and fixtures with function-scoped event loops by default.

| Directory | Marker | Scope |
| --- | --- | --- |
| `tests/unit/` | `unit` | Isolated checks, currently package installation |
| `tests/integration/` | `integration` | Pending real dependencies such as PostgreSQL |
| `tests/api/` | `api` | Pending HTTP contracts |
| `tests/e2e/` | `e2e` | Pending workflows across running components |

Create each directory with its first test. Run `uv run --locked pytest --cov=sluice --cov-report=term-missing` to see statement and branch coverage with missing lines. There is no minimum threshold. The package currently has no executable statements.

## Test environment

**Pending.** The matrix, receiver drill and foundation checks below are proposals. Store sanitized evidence with the revision under test. A mocked identity can verify authorization logic. It cannot establish that a deployed Clerk instance works.

Use an isolated PostgreSQL database, two users, two workspaces and two applications in the first workspace. Subscribe both applications to `document.completed`. Give HireStack three controlled receivers and the second application one receiver that records any unexpected traffic. Reset state between cases. Never target a live customer URL.

## Verification matrix

| PRD | Stimulus | Observable assertion |
| --- | --- | --- |
| P01 | Two simultaneous first requests for the same verified identity | One identity and one linked user, zero orphan users |
| P02 | Fail the first owner insert | Neither workspace nor membership persists |
| P03 | Alternate users on a reused pool, request the other workspace and list members | 404 on foreign details, no foreign rows or counts, no mutation |
| P04 | List credentials, revoke a key, attempt publication | List contains no secret. Revoked requests create zero events. |
| P05 | Publish to HireStack, then disable all matches and publish again | Three deliveries then zero. Second application receives no calls. |
| P06 | Fail the third delivery insert | Zero event rows, delivery rows and outbound requests for that publication |
| P07 | Return 204, 503 and timeout | Three independent histories, timeout has no invented status |
| P08 | Change a byte in the received body | Receiver rejects the request with zero business effects |
| P09 | Kill worker after claim, then restart recovery | Work is reconciled. Stale completion cannot overwrite a newer result. |
| P10 | Send ten equivalent requests concurrently, then a changed payload with the same key | One event and one set of deliveries. Conflict returns 409. Another recipient can use the same key. |
| P11 | Request replay as a member, then twice concurrently as owner | Member denied. One eligible claim. Prior attempts preserved. |
| P12 | Restore a backup into an empty environment | Compare counts and IDs, check readiness and keep outbound sends disabled during inspection |

## Receiver commits before timeout

1. Configure the owned receiver to atomically record the delivery ID and one business effect.
2. Delay its first response beyond the sender’s deadline. Prove the receiver commit happened first using a test barrier.
3. Record the sender timeout, then allow an eligible retry with the same delivery ID.
4. The receiver recognizes the committed ID and returns 204 without repeating the effect.
5. Assert **one event, one delivery, two attempts and one business effect**. Preserve the attempt timeline, delivery UUID and receiver count.

In the direct baseline, stop after step 2 and record the absence of automatic recovery. Repeat the complete experiment after retries exist.

## Foundation checks

- Run migrations on an empty database and compare the current revision to the expected head. Review the four initial tables and uniqueness constraints.
- Check liveness and readiness with PostgreSQL available, unavailable and restored. Bound readiness time.
- Reject missing, expired, invalidly signed and wrong-issuer tokens. Verify one valid real Clerk session independently.
- Exercise request cancellation and exception cleanup. Compare checked-out connection counts before and after.
- Test unauthorized access to both member and owner operations. A successful response must contain only permitted fields.

[Requirements](prd.md#acceptance-criteria) · [Commands](contributing.md#verification) · [Performance](benchmarks.md)
