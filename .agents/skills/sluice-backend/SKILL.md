---
name: sluice-backend
description: Extends Sluice's Python webhook backend with durable dispatch, independent workers, bounded retries, idempotency, dead-letter recovery and operational evidence in a separate Git worktree. Use for the backend reliability assignment.
---

# Backend reliability mission

Complete the ordered milestones in [roadmap](references/roadmap.md) in the backend worktree. Read [scope](references/scope.md) before any edit, [architecture](references/architecture.md) before design and [verification](references/verification.md) before committing. Maintain [progress](PROGRESS.md). Read the current root AGENTS.md, src/sluice/AGENTS.md and referenced engineering documents. Reconfirm source, tests and schema against the actual checkout.

Work on one coherent increment at a time: inspect, specify an observable outcome and failure case, implement, test, review diff, commit, update the checkpoint, continue. Commit implementation and tests together. Batch pushes every 10–15 verified commits or completed milestone, using only the backend feature branch, after verifying the origin and branch. Push remaining authorized commits before handoff. No forced pushes, PR creation, merging, deployment or production operations. Report push failures and continue local work where safe. Resume by reconciling actual Git history and checkpoint; do not invent verification.

Use the existing uv, FastAPI, async SQLAlchemy, Alembic, structlog, HTTPX, PostgreSQL and pytest workflow. Prefer small Python modules with explicit ownership. Do not add infrastructure merely to expand a technology list. Keep the baseline direct mode and its public contract working. Implement the durable worker path behind an explicitly opt-in setting until a coordinated frontend/API rollout. No writes in web/ or the other agent's checkout. See scope for shared-root files and isolated environments.

At milestone boundaries execute the relevant real PostgreSQL tests and full backend gates. Record outcomes and remaining risks. If an essential dependency cannot be obtained locally, mark that requirement blocked, continue independent work and report honestly. Finish all feasible core milestones autonomously. Do not auto-enable experimental execution in a deployed environment.
