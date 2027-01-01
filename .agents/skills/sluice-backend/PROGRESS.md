# Backend reliability checkpoint

Status — B1 complete. Proceeding to B2 (independent worker, leases, and crash recovery).

Next action — B2. Implement `queue.py`, `worker.py`, lease fencing, expired-lease recovery, and concurrent worker tests.

| Milestone | State | Evidence needed |
| --- | --- | --- |
| B0 Baseline | Complete | Clean isolated worktree on `feat/backend-reliability` (from `main` `cd16fa4`), isolated PG 18.7 at `127.0.0.1:55433`, `alembic check` clean at `0002`, ruff/mypy/pytest all pass (278 passed, 0 skipped, 97% branch coverage) |
| B1 Durable obligations | Complete | Migration `0003` (`delivery_jobs`), `webhook_delivery_mode` (default `"direct"`), atomic writes, rollback, zero-match, replay fencing, constraints, exact OpenAPI match (29 ops), 23/23 integration tests + ruff + mypy passed |
| B2 Worker and recovery | In Progress | Concurrent claims, leases, crash tests |
| B3 Retry and quarantine | Pending | Explicit finite policy, persisted schedule, redrive |
| B4 Publisher idempotency | Pending | Same-key concurrency, conflict, tenant scope |
| B5 Admission and isolation | Pending | Shared limits, fairness, bounded concurrency |
| B6 Operations | Pending | Metrics, readiness, lifecycle, runbook |
| B7 Benchmark and release review | Pending | Repeatable load/failure evidence, compatibility |
| SQS follow-up | Deferred by design | Decision based on measured workload and explicit scope |

For each completed increment record the observable result, test command and actual outcome, relevant commit subject or existing hash, remaining risk and next action. Keep a short decision log for material policy choices in backend engineering docs. Do not put credentials, payloads or sensitive URLs here.

## Increment log

- **B0 Baseline** (`add1848` kit install, `cd16fa4` base `main`): Verified isolated worktree `/home/naruto/.gemini/antigravity/worktrees/Sluice/sluice_backend_reliability_upgrade` (separate from Codex's `/home/naruto/production_projects/Sluice` on `feat/frontend-redesign`). Created branch `feat/backend-reliability`. Installed locked venv (CPython 3.15.2, uv 0.14.0). Started isolated PostgreSQL 18.7 cluster in `.pgdata/test` on `127.0.0.1:55433` (socket in `/tmp/sluice-rel-pg-test` due to Linux 107-byte `sun_path` limit). Baseline checks: `alembic upgrade head` (`0002`), `alembic check` clean, `ruff check .` passed, `ruff format --check .` passed (68 files), `mypy src` passed (41 files), `pytest -q --cov=sluice` passed (**278 passed, 0 skipped, 97% branch coverage**). Existing schema already provides `events.idempotency_key`, `events.request_hash`, `uq_event_idempotency`, and `deliveries.next_retry_at`. Next: B1.
- **B1 Durable obligations**: Added `webhook_delivery_mode` (`"direct"` default, `"worker"` opt-in), `webhook_max_attempts` (6), `webhook_max_age_seconds` (86400) to `Settings`. Added `uq_delivery_application` and `DeliveryJob` model (`delivery_jobs`) with composite tenant FKs, lease consistency CHECK, counts/state CHECKs, and due/expiry partial indexes. Added migration `0003_delivery_jobs_outbox.py` (clean `0002->0003->0002->0003` and `alembic check`). Updated `delivery.py` so worker mode atomically writes jobs and returns 201 without inline dispatch, endpoint test stays synchronous, and manual replay fences against queued/leased jobs and updates quarantined jobs cleanly. Direct mode and OpenAPI (29 ops) match baseline identically. Verified: `pytest -q tests/integration/test_foundation.py tests/integration/test_outbox.py tests/integration/test_direct.py` (23 passed), `ruff check`, `ruff format --check`, `mypy src`. Remaining risk: worker execution, retry scheduling, and lease recovery not yet implemented (B2–B3). Next: B2.
