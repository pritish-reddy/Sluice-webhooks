# Verification and handoff

## Per change

Check the working tree, targeted tests, changed behavior, failure case and staged diff. Review the page in a real browser for visible changes. Check the console and failed requests. Preserve unrelated tests. Avoid snapshots as the sole evidence for behavior. Store review captures outside the repository with names identifying milestone, viewport, theme and state.

## Full suite at M1, M4, M9 and M14

Confirm the commands against the current web README and package scripts. Use npm in web/. Run `npm ci` for a clean baseline and when validating lockfile changes. Preserve local configuration. Stop only project servers you started before building. Run these checks individually and record actual outcomes.

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx tsc --noEmit
npm run test:console
```

Start the production build with `npm run start -- --hostname localhost`. Verify it is serving the intended build on localhost:3000. From another terminal in web/ run the following.

```sh
npm run test:public
npm run test:marketing
```

Report missing dependencies or configuration precisely. Keep local synthetic checks separate from real Clerk validation. No production writes, new credentials or backend changes. Investigate warnings, broken imports, hydration errors and unhandled rejections. Require zero build warnings and zero TypeScript errors for a clean pass. Never hide warnings, weaken strict options or report blocked checks as passing.

## Browser matrix

- Desktop and mobile widths of 320, 390, 768, 1024, 1280, 1440 and 1920 CSS pixels. Include a short laptop viewport, touch, keyboard-only, 125% and 150% zoom, and both themes. Test reduced motion and WebGL disabled. Check contrast, focus order, Escape, target size, readable code and page overflow.
- Check headline, Get started, Read the docs, Sign in, authenticated dashboard action, product menu, theme persistence, anchors, GitHub links, feature previews, copy, publisher, recovery, reset, FAQ, footer and back navigation. Verify old seasonal preferences cannot activate a scene or change the ordinary theme.
- Run publish → select failed receiver → inspect → replay → verify the unchanged siblings → reset. Demonstrate that the timeout remains unknown. Interrupt an in-flight action. Confirm demo interactions send no backend traffic and sensitive values never appear.
- Compare matching M0 and M1 screenshots, then compare the final result to M1. Measure hero element positions before and after hydration, font settlement, 3D loading and theme switches. Check unexpected movement directly because layout shift scores may exclude recent input. Aim for zero visible hero jumps.
- For performance, compare like-for-like production builds with a consistent device and network profile. Record cold-load transfer, LCP, CLS, responsiveness and frame stability with effects enabled and disabled. Aim for LCP under 2.5 s, CLS below 0.05, smooth desktop motion, adaptive mobile quality and Lighthouse performance 90+ and accessibility 95+. Record lab conditions, tool availability and regressions. Keep field INP distinct from local interaction samples. No invented measurements.

## Final report

Identify the starting revision and last local commit. Compare the branch changes to that baseline with Git name-status including renames. Account for uncommitted changes separately. List every deleted path, every modified component and other changed files. Include dependency decisions, external asset credits, exact command results, build warnings, visual findings, accessibility checks, screenshot locations and unresolved limitations. Verify the implementation diff is confined to web/. Distinguish original working-tree edits from this work. Follow the authorized batch push cadence. No deployment.
