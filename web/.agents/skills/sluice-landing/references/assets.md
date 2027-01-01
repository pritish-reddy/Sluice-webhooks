# Assets and rendering

The custom mark and moving strands are the main artwork. Build original geometry from the existing Sluice mark. Prefer procedural geometry, simple materials and existing Motion, CSS or SVG for interface transitions. Choose the smallest rendering stack that proves useful. Keep the scene isolated and dynamically loaded. Do not introduce a second full animation framework for one timeline.

Free external assets are allowed. For studio lighting, evaluate [Studio Small 09](https://polyhaven.com/a/studio_small_09) at modest resolution against procedural lights. Check [Poly Haven’s asset license](https://polyhaven.com/license). Prefer the lighter option when captures look equivalent. Search for supporting assets only to solve a specific visual problem. No stock model replacing the Sluice logo, no videos, no external scene embeds, hotlinks, opaque executable downloads or paid dependencies.

Before incorporating an asset verify its author, source, exact license and redistribution terms for a public repository. Keep the license and required credits with the distributed asset. If uncertain, leave it out and implement an original alternative. Store only optimized, used runtime files. Keep raw studies and browser screenshots outside the repository. Check that no runtime dependency silently fetches external presets.

Record each shipped external asset in the table below. For a procedural-only result record that decision in PROGRESS.md.

| Local path | Source and creator | License link | Redistribution and credit | Changes | Shipped bytes |
| --- | --- | --- | --- | --- | --- |

Measure the added JavaScript, texture and geometry bytes on a cold load. Cap device pixel ratio and reduce detail on constrained devices. Avoid per-frame React state updates and expensive full-screen effects. Check idle GPU work, context loss and repeated navigation. Revert or simplify effects that harm usability.
