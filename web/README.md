# Sluice web

The Next.js App Router serves a public home page, Clerk sign-in and sign-up, and a protected workspace dashboard. The avatar menu signs out. FastAPI verifies every bearer token and determines workspace access from PostgreSQL.

## Run locally

Use Node.js 22.18+ with native TypeScript support for the test runner. This checkout was verified with Node 26.15.1 and npm 12.2.3. Run commands here in `web/`. Python dependencies stay at the repository root.

1. Run `npm ci`.
2. Follow the [Clerk and database setup](../docs/authentication.md#local-browser-smoke-test). Preserve existing files. Use [the example](.env.example) only as a reference. The existing development application's **API keys** page supplies the publishable key for `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and the server secret for `CLERK_SECRET_KEY` in ignored `.env.local`. Keep the secret out of client code. Use `NEXT_PUBLIC_API_BASE_URL=http://localhost:8000` and configure the same instance's Frontend API origin as the FastAPI issuer in the root `.env`.
3. Start FastAPI as documented and run `npm run dev` here. Visit [localhost:3000](http://localhost:3000). Use the exact origin on both allowlists. Never create a new Clerk application for this step.

The dashboard displays the Clerk account and the public Sluice UUID. Create a workspace, reload the page and confirm the owner role. Follow the [browser checklist](../docs/authentication.md#local-browser-smoke-test) to verify sign-out. Keyless setup is disabled. Missing configuration keeps the dashboard inaccessible.

## Verification

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

Client tests use Node's test runner, a simulated token provider and intercepted requests. They do not load Clerk credentials. The production build uses public environment values at build time. Rebuild after changing them. A build does not verify an interactive session.

API failures show a validated request ID when available. Refresh after an invalid pagination cursor. The planned interface takes inspiration from Clerk and Stripe for typography and information hierarchy while keeping an original design. Full product design and delivery workflows remain planned. Vercel hosting is planned and has no deployed verification yet.
