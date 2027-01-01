---
name: sluice-landing
description: Implement or resume Sluice’s public landing page redesign in web/, including holiday removal, its ribbon and 3D brand mark, and the connected webhook simulation. Also use for guides, authentication and console milestones when authorized.
---

# Sluice landing page

## Scope

Use the scope in the active request. Keep all writes inside `web/`, including tests and the progress log. Preserve sign-in, sign-up, dashboard links, existing app functionality, documentation routes, theme behavior and the product’s actual guarantees. No changes to backend files, secrets, deployment or API behavior. Preserve protected route and session boundaries. Keep changes to landing styles scoped. No videos.

## Start or resume

1. Identify the Git root and confirm this is the Sluice checkout. Read root and web AGENTS.md, the repo checkpoint, frontend boundaries and verification instructions. Use the installed Next.js docs where required. Root engineering docs are read-only for this assignment. Report proposed out-of-scope documentation updates at handoff.
2. Inspect branch, local changes, recent commits, package scripts and relevant code. Preserve unrelated edits, including staged changes. Work on a dedicated local feature branch. Resume existing work where possible. Push only as explicitly authorized to the dedicated branch. Never deploy, merge, rewrite history or discard user work.
3. Read [progress](PROGRESS.md) and [milestones](references/milestones.md). Reconcile the log with actual code, tests and Git history. Start at the earliest unmet dependency. If directed to a limited portion, stay within that scope.
4. Read only the active milestone’s brief plus [verification](references/verification.md). Treat discovered source behavior as authoritative. An outdated file hint is a reason to locate the live equivalent.

## Work loop

- Set one observable outcome and its failure case. Inspect the current state in a browser where relevant. Plan the smallest coherent change.
- Implement it with focused tests and check the diff. Inspect the result visually for UI work. Fix defects before moving on. Never delete a valid assertion to make a check pass.
- When commits are authorized, make one local commit per independently reviewable, working change. Stage explicit paths or hunks. Inspect the staged diff and preserve unrelated staged work. Keep the checkpoint with the change when practical. Use meaningful subjects, e.g. `feat(web): link delivery selection to the trace`. No commit count target.
- At a milestone boundary run the required checks. Record evidence, remaining risk and the next specific action in PROGRESS.md. Use Git history for the containing commit hash. Never invent a result. Keep the log small.
- Continue through the authorized milestones in the same run while possible. On interruption leave a precise resume point. If a dependency is blocked, isolate it, continue independent checks and report it. A failed or unverified gate stays open. A new session needs to start or resume the workflow explicitly.
- Finish with the report specified in verification. Never expand the redesign to the docs or dashboard without a separate scope decision.
