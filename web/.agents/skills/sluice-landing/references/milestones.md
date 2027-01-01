# Milestones

The order front-loads product behavior so artwork responds to real demo state. Each row may require several coherent commits. Follow the milestones in order unless an independent verification task can proceed while blocked.

| ID | Focus | Ready to advance when |
| --- | --- | --- |
| M0 | Read [cleanup](cleanup.md) and [verification](verification.md). Establish route, visual, performance and test baselines. | There is evidence for comparing the original nonseasonal homepage to M1. Record any unavailable evidence explicitly. |
| M1 | Follow [cleanup](cleanup.md). Keep visual redesign out of this diff. | No seasonal runtime, styles, assets or leftover dependencies. Baseline UI still works. Run the full verification suite before redesign. |
| M2 | Read [simulation](simulation.md). Build a shared typed state model and tests from the existing examples. | Deterministic publish, select, replay, cancellation and reset work without network access. |
| M3 | Connect routing, delivery table and inspector to that model. | One selection updates all views. Direct section links work without prior interaction. |
| M4 | Wire the existing language examples and replay controls into the same scenario. | A user can publish, inspect, recover and reset with keyboard or touch. Run the full suite. |
| M5 | Read [design](design.md). Refine navigation and interaction states. Preserve brand and auth-aware navigation. | Desktop and mobile navigation, theme persistence, dropdown focus and CTA destinations pass review. |
| M6 | Compose the ribbon and original Sluice geometry. Consult [assets](assets.md). Start with the static composition, add motion, then integrate simulation. | Static and enhanced hero both pass. Verify the performance impact against M1 and run the full suite. |
| M7 | Refine section order, transitions, explorer, code presentation, open source, FAQ and closing CTA. | Every section has a purpose. No repeated disconnected demos. Natural scrolling and section links work. |
| M8 | Run [verification](verification.md) on the final production build. | Scope, behavior, performance and visual results are documented. All blockers or remaining limitations are explicit. |

A milestone is a review boundary. Within one, split model, rendering and refinements when each intermediate version is functional. Keep changed behavior and its tests together.
