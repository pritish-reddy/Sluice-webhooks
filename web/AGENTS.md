# Sluice web

Read the [root instructions](../AGENTS.md) and [checkpoint](../docs/progress.md). Work in `web/` with npm, App Router, strict TypeScript, Tailwind and `@/*` imports. Keep the root Git repository and independent lockfiles. Run `npm ci`, `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` here.

Use the existing Clerk instance. Preserve ignored environment files and disable keyless setup. Keep secret keys server-side. Protect dashboard pages with Clerk and use [the client](src/lib/api.ts) for bearer requests. Never persist or log session tokens. FastAPI validates identity and membership on every protected request. Keep PostgreSQL access behind FastAPI. Keep synthetic tests independent of the [real sign-in check](../docs/authentication.md#local-browser-smoke-test).

Read [frontend architecture](../docs/frontend.md) before changing console state, public guides or design tokens. Preserve session, workspace and role boundaries. Keep one-time secrets out of query caches. Generate publication examples for server-side execution. Preserve owner-only controls and FastAPI authorization. Keep study assets untracked.

Run `npm run test:console` after the build and `npm run test:public` against localhost:3000. See [verification](README.md#verification). For contract changes regenerate `npm run docs:reference` against local FastAPI and review the diff.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
