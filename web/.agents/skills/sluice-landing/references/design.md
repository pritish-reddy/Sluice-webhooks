# M5–M7 · Design direction

## What belongs to Sluice

Preserve the logo, existing Inter typography, purple-to-cyan strands, theme tokens, headline and primary links. Keep “Signed webhooks. Every attempt in view.” readable on first paint. The fine strands are the visual signature. Let one strand become the selected delivery path. Keep colors for delivery outcomes distinct from the brand gradient and pair each with text or an icon.

## Hero composition

- Start with the existing left-aligned copy, generous whitespace and right-side narrowing point of the ribbon. At that point, place a single custom dimensional interpretation of the two shapes in the Sluice mark. Match its silhouette to the actual brand asset. Use restrained bevels, a frosted face, a narrow colored edge and a soft studio reflection. In light mode it should read on pale paper. In dark mode control highlights against deep ink.
- A fine pulse enters the mark and splits into three outgoing strands. On deliberate demo activation, repeat it in sync with the event. The hero’s accessible demo action should lead to the same simulation. Do not make visitors hunt for a clickable canvas. Use a real link or button, and keep the original two CTAs prominent.
- Slight pointer tilt and strand displacement may settle smoothly. Keep text, layout, controls and hit areas still. Use normal touch scrolling. Do not place a fixed canvas over the page. Reserve dimensions before enhancement loads. On narrow screens place the art below the text and simplify it. Avoid clipping focus rings.
- Keep the existing ribbon as a fallback. Load WebGL only when beneficial. If unsupported, reduced motion is requested, assets fail or context is lost, show a composed static mark and strands. Preserve interaction through HTML. Pause work offscreen and on tab hide. Clean up listeners, animation frames and GPU resources on unmount.

## Page rhythm

1. **Navigation.** Keep the floating bar. Tighten spacing after removing the seasonal control. Preserve menu semantics, keyboard dismissal and focus return. A small two-piece logo movement, theme icon transition and arrow movement are enough. Use short press feedback and keep target bounds fixed.
2. **Routing and inspection.** Bring the trace directly below the hero. One optional scroll transition can align the exiting strands with the diagram. Favor a compact product surface with connected trace, rows and inspector. Let visitors see cause and effect on a typical laptop. On phones use a vertical route and inline details. Preserve existing fragment IDs and deep links when combining sections.
3. **Developer experience.** Keep the contrast of the dark code section. Make the selected language, sample response, copy action and run result easy to scan. Allow code to scroll within its region without widening the page.
4. **Feature explorer.** Preserve the six existing capabilities and their documentation paths. Use one preview area with meaningful examples. A second optional transition may ease a dashboard preview into place. Keep text legible and interaction available throughout.
5. **Open source, FAQ and close.** Show one real source link tied to a concrete question such as how signing works. Verify the destination. Preserve FAQ access, final CTA, ribbon echo and footer links. Keep this portion quiet.

## Review standard

Compare at least two hero compositions using browser captures in a temporary directory. Select the one with the clearest headline, most recognizable Sluice silhouette and most understandable event route. Explain the choice briefly. Do not ship both variants.

Reject interchangeable feature-card grids, arbitrary glowing objects, repeated gradient panels, fake metrics, logo walls without evidence, scroll hijacking, autoplay video, cursor replacements and text that waits for a reveal. If the visitor cannot tell what changed after pressing Replay, prioritize interaction clarity over polish.

Design discussions that informed this brief include [r/Design](https://www.reddit.com/r/Design/comments/1nnngcs/) and [r/UI_Design](https://www.reddit.com/r/UI_Design/comments/1w70kqb/). They describe subjective reactions to repetitive layouts. Use Sluice’s own behavior as the design test.
