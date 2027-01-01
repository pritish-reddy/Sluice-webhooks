# M0–M1 · Remove the holiday experience

## Baseline

Record the current commit and existing user changes. Use the browser before edits. Capture the ordinary homepage in both themes with the seasonal experience off. Include the nav, headline, CTAs, demo and footer. Record the seasonal toggle locations on desktop and mobile. Check the signed-out links and auth-aware branch without using private credentials. Inspect browser tests and record pre-existing failures.

## Audit and removal

Paths below are relative to web/ and are leads from the reviewed source. Check the working branch for differences.

1. Trace `src/components/marketing/nav.tsx` for HolidayToggle, string lights and both desktop and mobile controls. Preserve ThemeToggle, menu keyboard behavior, links and authentication.
2. Inventory all of web/, including hidden source, tests, scripts, config, styles, context, hooks, lib and public assets. Inspect tracked and untracked project files without reading private environment contents. Include filename searches, binary asset paths, lazy imports, loaders, package manifests and CSS URLs. Search case-insensitively for holiday, christmas, xmas, santa, snow, sleigh, tree, aurora, reindeer, winter, sparkle, 3d-theme, lights, seasonal keys, scene imports and related aliases. Follow references to generic filenames, embedded shaders, GLB/GLTF, textures, HDRs and compressed files. Classify matches by ownership. Preserve unrelated tree structures, icons and artwork.
3. Remove only the holiday portion of `src/app/layout.tsx` including early storage initialization, data attribute and provider. Preserve `sluice:theme`, OS preference, ThemeProvider, Clerk, fonts and unrelated scripts. No runtime should depend on the old seasonal key. A previously saved value must have no effect.
4. In `src/app/page.tsx`, unwrap festive buttons and remove the holiday scene. Restore normal CTA styling as needed. Keep SluiceFlow and flow.mjs, including offscreen pausing and reduced motion. Preserve the existing headline, signed-in dashboard action, Get started and Read the docs.
5. Check showcase, replay, explorer, shared UI, site.css, global styles and Tailwind configuration for holiday-specific logic, conditional motion and overrides. Remove dynamic imports, canvas overlays, effects, observers, animation frames, callbacks and listeners belonging to the seasonal mode. Delete all confirmed seasonal files and empty directories, including holiday-mode, holiday-ui, holiday-scene, holiday-canvas and holiday-models where present. Do not leave commented-out code or rename old holiday assets as the new hero.
6. Update `tests/marketing.browser.mjs` and any other affected tests. Replace seasonal-only expectations with coverage for the ordinary theme and core behavior. Retain replay, mobile, keyboard, native scrolling, no API traffic and reduced-motion checks.
7. Inspect imports, build tooling, type references and actual nonseasonal uses of three, @react-three/fiber, @react-three/drei, @types/three and other additions. Remove genuinely unused direct packages via npm and inspect the lockfile diff. A transitive package may remain. M6 may reintroduce a minimal, justified subset in its own change.
8. Repeat the audit across shipped code, tests and assets, excluding generated caches, dependencies and this instruction package. Explain any remaining legitimate matches. Compare M1 against M0. Verify no layout jumps during load, hydration or theme changes. Keep the hero and both CTA positions stable. Run the full suite before starting redesign.
