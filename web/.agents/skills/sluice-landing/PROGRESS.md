# Sluice frontend checkpoint

Baseline cd16fa4 on feat/frontend-redesign, clean. [Inventory and decisions](references/inventory.md) · [Gates](references/verification.md)

**Next action** — Inspect each feature with synthetic data and role checks

| ID | State | Work and acceptance | Files | Evidence, commit or limitation |
|---|---|---|---|---|
| M0 Audit | VERIFIED | Record routes, initial states and production captures | inventory, tests | ee9fb9a · production and fixture captures |
| M1 Cleanup | VERIFIED | Remove optional scene and packages. Verify saved preference ignored | app, marketing, models, npm | a123d79 · clean/ all checks passed, see build note |
| M2 Foundation | VERIFIED | Unify surfaces, states, interaction and focus | globals.css, ui | tokens/ · 390 dark CTA focus and 1440 light menu, Escape |
| M3 Navigation | VERIFIED | Reach every section with pointer and keyboard | nav, site.css | nav/ + nav2/ · 320, 390, 430, 801, 1440. Escape focus and zero bar overflow |
| M4 Hero | VERIFIED | Compare two compositions and exercise fallback, pause and theme | flow, mark, page | 56ea2be · all gates passed in hero/, 13 unit tests and no build warning |
| M5 Simulation | VERIFIED | Guard run identity, selection, replay and reset | simulation, tests | 12d4bde + integration · 3 reducer tests, linked timeout, replay, interruption at 390/1440 in demo/ |
| M6 Routing | VERIFIED | Connect destination buttons with signed branches and acceptance | trace | trace/ + trace2/ · inspected three outcomes, rerouted mobile line around label |
| M7 Inspection | VERIFIED | Link the table, attempts, readouts and six features | showcase, explorer | inspect/ and inspect2/ · expanded attempt log, tab inspection, timeout and mobile receipt |
| M8 Publisher | VERIFIED | Run local examples and match response ID to trace | publisher, snippets | pub/ and pub2/ · invalid JSON, Python draft, response ID matched at 320/390/1440 |
| M9 Recovery and close | VERIFIED | Preserve ID and history. Verify FAQ, source and CTA | replay, page, faq | 2908ab9 · landing/ full suite passed on lint retest, 16 unit tests |
| M10 Guides | VERIFIED | Search, deep links, operations and mobile navigation work | app/docs, features/docs | docs/ + docs2/ · all 18 guide links checked, operation search and reload at 320–1440 |
| M11 Account | IMPLEMENTED | Keep Clerk routing, unavailable state and noindex | (account), layout | auth3/ and auth4/ · sign-in/up unavailable, recovery and guide navigation. Real Clerk blocked. |
| M12 Shell | VERIFIED | Navigate scoped views, dialogs, errors and mobile drawer | dashboard | shell3/ · built CSS, fixture passed including drawer focus loop, Escape restore, palette and form focus |
| M13 Operations | IN PROGRESS | Inspect each feature with synthetic data and role checks | features, console tests | — |
| M14 Final | PENDING | Complete production matrix, scope, performance and remote check | verification, progress | — |

## Evidence and open gates

- Captures and logs under /tmp/sluice-review. Baseline base/ used Playwright Chromium, cold localhost, no throttling. At 1440 light, LCP 204 ms, CLS 0, 749272 resource transfer bytes excluding HTML. Heading and actions stable after font load. Console suite passed.
- Default local build stopped at production SITE_URL validation. Use process-only empty Clerk pair and site override, local API and CI mode as in a clean anonymous build. Leave private files untouched. Real sessions, webhooks and deployment outside local evidence.

- M1 removed all eight seasonal models, their register and five components. npm uninstall restored both manifests to ad06ded. Only regression tests reference retired preferences. The flow lights array is ordinary ribbon artwork. At 1440 light, 741208 resource bytes, LCP 104 ms and CLS 0. No change in heading or CTA coordinates across five samples. Lighthouse desktop 100 performance and 99 accessibility, heading order and tab label need attention in explorer.

- M1 npm ci, lint, typecheck, 13 unit tests, build, tsc and all three Chromium suites passed. Theme switch stable. Pre-existing multiple-lockfile warning led to 5f7dff2, typegen and dev passed with explicit web root. Confirm next production build. 0d42157 checked all guides against baseline. npm reports ESLint 9 deprecation and blocked esbuild postinstall, esbuild fixture works.

- M4 chose the larger mark at 77% desktop, 53% mobile. The smaller, shifted alternative crowded the heading and weakened the branch split. Toned down specular wash at maximum tilt after inspection. Procedural GLSL and bevels derived from the project SVG, no external assets, texture or mesh downloads. Initial lazy renderer 3488 JS bytes before compression. At 1440 light LCP 108 ms, CLS 0, resources 745280 bytes. WebGL loss preserved the static mark. SwiftShader reported driver stalls with capture readbacks.

- The new Turbopack root left stale generated chunks in web/web/.next after switching roots. Moved those to the temporary review directory. Unmodified ESLint passed on rerun. Source links match transport.py line 238 and receiver.py on main at cd16fa4.

- Missing configuration and anonymous redirect exercised. Real Clerk forms, password manager and challenges require separate verification with a suitable development pair. No private configuration changes.
