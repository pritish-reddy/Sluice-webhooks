# Sluice web

The Next.js App Router serves the public Sluice site, [18 developer guides](http://localhost:3000/docs), Clerk account pages and the [developer console](http://localhost:3000/dashboard). FastAPI validates every protected request. See [frontend architecture](../docs/frontend.md) and the [contract](../docs/api.md).

## Run locally

Use Node.js 22.18+ with native TypeScript support for the test runner. This checkout was verified with Node 26.15.1 and npm 12.2.3. Run commands here in `web/`. Python dependencies stay at the repository root.

1. Run `npm ci`.
2. Follow the [Clerk and database setup](../docs/authentication.md#local-browser-smoke-test). Preserve existing files. Use [the example](.env.example) only as a reference. The existing development application's **API keys** page supplies the publishable key for `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and the server secret for `CLERK_SECRET_KEY` in ignored `.env.local`. Keep the secret out of client code. Use `NEXT_PUBLIC_API_BASE_URL=http://localhost:8000` and configure the same instance's Frontend API origin as the FastAPI issuer in the root `.env`.
3. Start FastAPI as documented and run `npm run dev` here. Visit [localhost:3000](http://localhost:3000). Use the exact origin on both allowlists. Never create a new Clerk application for this step.

Apply [revision 0002](../docs/contributing.md#prepare-development) on the confirmed development database before using the direct API. The separate disposable test cluster is reserved for automated tests. `SITE_URL` defaults to `http://localhost:3000` in development and `https://sluice.site` for built metadata. Use the [Vercel production settings](../docs/production-environment.md#vercel) and [release runbook](../docs/deployment.md). Keep live keys out of previews.

Open the workspace menu to create or switch workspaces. **Workspace** shows your account, Sluice ID, current role and member list. Use the avatar for profile management and sign-out. Command or Control plus K opens navigation. The first webhook checklist links keys, applications, approved endpoints and test results. The operator must separately [enable outbound access](../docs/contributing.md#webhook-configuration). The publishing playground generates requests for a server environment. Never paste publisher keys into payload fields.

## Verification

Run in `web/` after `npm ci`. Install the Playwright Chromium headless shell once with compatible OS runtime libraries.

```bash
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium --only-shell
npm run test:console
npm run start -- --hostname localhost
```

In a second terminal in `web/` run the anonymous public and [marketing checks](../docs/frontend.md#browser-review).

```bash
npm run test:public
npm run test:marketing
```

The marketing suite uses synthetic examples on the home page and checks that they send no requests to the local API. Use a configured local build for the real sign-in page. The console fixture bundles synthetic adapters solely inside the test process. Its styles come from the latest production build. Set `SLUICE_SCREENSHOTS` to a temporary directory outside the checkout for visual review. Public smoke tests run signed out. Verify [real Clerk sign-in](../docs/authentication.md#local-browser-smoke-test) separately.

With the default local FastAPI server running on port 8000, `npm run docs:reference` refreshes the public method and field index. Review `git diff` for intended changes and update article text and typed client contracts together. The deployed site needs no live schema endpoint. Rebuild after changing the public API base, Clerk publishable key or site URL.

## Shared documentation figures

`npm run dev` and `npm run build` stage the figures listed in [the manifest](src/features/docs/figures.json) from the repository’s [canonical assets](../docs/assets/). The generated `public/docs-media/` folder is ignored. Add the caption and alternative text to the manifest when publishing a new figure. For a Vercel build rooted at `web/`, enable **Include source files outside of the Root Directory** so the build can read `docs/assets/`. See the [Vercel monorepo settings](https://vercel.com/docs/monorepos/monorepo-faq).
