# Sluice frontend

[Documentation](README.md) / [Local setup](../web/README.md) / [REST contract](api.md)

The public site, searchable developer guides and private console share one App Router project. Run it at [localhost:3000](http://localhost:3000) with the local API at [localhost:8000](http://localhost:8000). Vercel serves the public site and dashboard at [sluice.site](https://sluice.site).

## Route ownership

| Route | Rendering and data |
| --- | --- |
| `/` | Server page with session-aware links. Client components handle navigation, the ribbon and interactive examples. All product demonstrations use local state and synthetic data. |
| `/docs` and article paths | Static server pages from [articles](../web/src/features/docs/articles.ts). Local search indexes guide text and operation paths. The [reference generator](../web/scripts/reference.mjs) selects methods, paths, success statuses, workspace requirements and field names from development OpenAPI. |
| `/sign-in`, `/sign-up` | Clerk path routing. Missing settings, loading and failed SDK states are handled by the account layout. Keyless provisioning is disabled. |
| `/dashboard` | [Proxy](../web/src/proxy.ts) protection and server session check. The browser resolves the local Sluice profile and workspace list. New users see workspace creation. |
| `/dashboard/{workspace}/{view}` | The workspace UUID is public. The [page](../web/src/app/%28account%29/dashboard/%5Bworkspace%5D/%5B%5B...view%5D%5D/page.tsx) selects a feature after validating the route shape. Console features render inside a verified workspace. |

The overview uses one to ninety UTC days supported by FastAPI. The UI offers today, 7, 14, 30 and 90 days. Recharts loads for nonempty series. Each chart has a table alternative. Dates without deliveries are absent. An em dash distinguishes unavailable durations or rate from a measured zero. The first-webhook checklist derives progress from loaded pages, the selected application and its newest enabled endpoint. Load more records to extend that evidence. The final inspection link stays open because the API has no inspection receipt.

## Session and data boundaries

- [Clerk](authentication.md) authenticates the person. The [client](../web/src/lib/api.ts) obtains a current bearer for every request and refuses redirects, ambient cookies and HTTP caching. Only the exact local HTTP origin or HTTPS is usable for the API. The optional version suffix defaults to `/v1`.
- The account and session identify the mounted console. Its query client is replaced on workspace changes. Detail access must succeed and match the URL before resource views mount. A separate resource cache is scoped to route and role. Reads consume the query signal, including cancellation during token acquisition. Scope changes remove the previous view and discard its queries and form state. Only the theme and a per-profile last workspace UUID are stored as Sluice preferences. FastAPI checks current membership on each request.
- Workspace details, members and keys select scope by path. Application, endpoint, history and overview calls use `X-Workspace-Id`. Cursors stay attached to their filters and parents. Page errors expose a reviewed message and a validated request ID. Refresh to restart a stale cursor.
- Mutations require an explicit action. No automatic mutation retries run. Reconcile ambiguous outcomes before submitting again. Secret issuance responses stay in a mounted result dialog outside TanStack Query. Closing discards the value and refreshes affected data. Copying uses the system clipboard, which can outlive the dialog.
- [Publisher examples](../web/src/lib/snippets.ts) use an environment variable on the publisher server. The playground generates code locally, accepts no publisher credential and cannot POST business events using Clerk. Every submission is independent. The endpoint test is a distinct management operation that can cause real outbound traffic.
- Only owners manage publisher keys, change URLs, rotate signing secrets or replay failed and unknown deliveries. Both roles can register an approved endpoint and receive its first signing secret. A timeout is uncertain. Receiver bodies are unavailable. See [replay](reliability.md#replay-rules) before retrying.

## Visual system

[Global CSS](../web/src/app/globals.css) maps ink `#14152E`, violet `#5048FA`, blue `#29ABFF`, cloud `#F7F8FF` and white into text, accent, surface, border and status variables. The site supports light and dark themes; a root bootstrap applies the saved `sluice:theme` preference or the system setting before hydration. The switch is available on the public site, guides, account pages and console. Paired logos, guide screenshots, Clerk forms and the hero canvas adapt with the theme, including portalled dialogs. Tailwind utilities handle local layout. Radix supplies dialog and menu keyboard behavior. Lucide supplies interface icons. Local Inter uses the [SIL license](../web/src/app/fonts/OFL.txt). The system monospace stack covers IDs and code.

The owner-supplied Sluice kit is the source for [production brand variants](../web/public/brand), app icons, sharing preview and [marketing motion](../web/src/components/marketing/). The original 12-second canvas renderer pauses on reduced motion, visibility changes and intersection loss. It cleans up observers and frame handles. Keep private captures and design studies outside the repository. Use the [reviewed documentation assets](evidence.md) for the public guides. Keep the public site's marketing examples explicitly illustrative.

The public home page also has an optional, locally persisted Holiday mode. Its isolated provider synchronizes `data-holiday` on the document root without changing the light/dark theme; the full-screen Three.js scene is loaded only while enabled and unmounts after its exit fade. Marketing sections become translucent only in this mode, and the scene honors reduced motion.

### Marketing page

Keep the [home page](../web/src/app/page.tsx) in normal document flow. Use [marketing styles](../web/src/components/marketing/site.css) for the 1520 px content limit, section rules, fluid gutters and headline scale. Pair a short heading with a lead, then give the product illustration room. Stack the preview and its supporting data on smaller screens. Leave guide typography and console density independent.

- Keep one [example event](../web/src/components/marketing/examples.tsx) consistent across the dashboard preview, event diagram, publisher response and manual replay. Distinguish HTTP 201 from the individual receiver results. A timeout has an unknown outcome. Replay adds an attempt with the original delivery ID. Keep these controls disconnected from live endpoints.
- Use the existing Radix menu and [Radix Tabs](https://www.radix-ui.com/primitives/docs/components/tabs) for keyboard control. The [explorer](../web/src/components/marketing/explorer.tsx) uses the primitive directly, following the [shadcn tab pattern](https://ui.shadcn.com/docs/components/radix/tabs). Keep the selection under visitor control. In-page menu links send focus to the destination. Use `overflow: clip` for decorative backgrounds so focus cannot scroll the artwork.
- The [event diagram](../web/src/components/marketing/trace.tsx) uses original SVG paths inspired by [Magic UI Animated Beam](https://magicui.design/docs/components/animated-beam). Keep the labeled route readable at rest. Only run packets when the diagram and document are visible. Use [Motion](https://motion.dev/docs/react-scroll-animations) for on-screen entrances, preview changes and the closing artwork. Respect reduced motion and avoid pinning sections or taking over scroll input.

## Browser review

The mobile capture shows the public landing page. The public suite also checks guide navigation and search at several widths. The authenticated console uses a separate browser fixture. [Mobile capture](assets/screenshots/mobile-view.webp)

Website guides stage the allowlisted figures from `docs/assets/` into the web build. The same source files appear in the repository walkthrough. [Asset setup](../web/README.md#shared-documentation-figures)

Use the [web checks](../web/README.md#verification). The public suite runs against a built local Next.js server in an anonymous browser. It checks menus, outcome switching, examples, documentation search, reduced motion and protected redirects. The console suite bundles actual components with synthetic identity, navigation and intercepted API responses in an isolated browser. It consumes production CSS. No test seam is exposed by the app. These checks are separate from [interactive verification](authentication.md#local-browser-smoke-test).

The [marketing suite](../web/tests/marketing.browser.mjs) covers 375, 390, 768, 1024, 1280, 1440 and 1920 px. It checks section focus, native scrolling, dashboard framing, delivery results, keyboard and pointer controls, clipboard output, replay and reset, FAQ expansion, reduced motion, Holiday mode and absence of requests to the local API. Review screenshots at these widths and separately check browser zoom at 125% and 150%. Compare line breaks, diagram labels, code readability and the full dashboard frame after selecting a row.

For the public and console suites review 375, 390, 768, 1024, 1440 and 1920 pixel widths. Inspect keyboard focus, all ribbon phases, the mobile article picker, status labels, chart tooltips, form overflow, dialog closure and both themes. Run with `SLUICE_SCREENSHOTS` pointing outside the checkout for temporary review captures. Never capture a real secret, user session or private event.

## Limits and release gate

The API lists endpoints under one application. History identifies endpoints by UUID and exposes HTTP status, classification and duration. It cannot supply receiver bodies, arbitrary destination registration, automatic retries, invitations, role changes, billing or workspace deletion. The overview is a snapshot. Refresh for new activity.

The [Next build](../web/next.config.ts) checks [production variables](production-environment.md#vercel). Live Clerk sessions on the web are limited to `https://sluice.site`. Development uses `http://localhost:3000`. The canonical home and guides share the apex and a local Open Graph asset. Keep account pages noindex and outside the sitemap. Next inlines public values at build time, so changing them requires a rebuild.

Before promotion set the web origin, the API base and the Clerk pair for the deployment environment. Follow [outbound configuration](contributing.md#webhook-configuration) and the [deployment checklist](deployment.md). Verify an approved HTTPS receiver with synthetic data, signature validation, duplicate suppression and a reconciled owner replay. No hosted success is inferred from a local browser or loopback result.
