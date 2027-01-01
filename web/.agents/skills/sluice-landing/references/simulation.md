# M2–M4 · One event across the page

## Product story

The visitor wants to know which receiver failed and whether replay will resend to everyone. They should be able to answer both questions without signing in, reading a tutorial or finishing an animation.

Start with a populated example so a visitor arriving from a deep link can inspect it immediately. Keep a visible “Simulation · No requests sent” label in context. Use synthetic data only. Never call the API, send to a URL, run arbitrary code, request a secret or store the example payload outside page memory. Clipboard writes require explicit action.

## State and interactions

Inspect `src/components/marketing/examples.tsx`, `trace.tsx`, `showcase.tsx`, `explorer.tsx`, `publisher.tsx` and `replay.tsx`. They already contain related examples. Consolidate the selected delivery, current event, per-delivery attempts and run state. Keep unrelated local UI state local. Prefer a small typed reducer and shared client boundary around participating views. Keep static page content and auth-aware rendering server-side. Avoid making the whole app a client component.

| Interaction | Expected behavior |
| --- | --- |
| Open page | Show the example event and three outcomes. Select Audit trail in trace and inspector. No autoplayed network activity. |
| Send test event | Publish a fresh local example with distinct event and delivery IDs. Show 201 accepted separately from the three delivery results. A compact trace fans out. The visible outcome is available without waiting for the animation. |
| Inspect | Selecting a branch or table row updates both, the details and the relevant attempt timeline. Never steal focus or jump the scroll position. |
| Run example | The publisher uses the same simulation action. Preserve cURL, Python, JavaScript, copy and example response. If JSON is editable, validate it, indicate errors inline, and keep the last valid result on invalid input. Do not treat the code samples as executable browser code. |
| Replay Audit trail | Explain the simulated receiver is restored and replay is an owner action. Keep its delivery ID. Append attempt 02 with HTTP 204 while preserving attempt 01 with HTTP 503. Animate just this branch. Update every view. Other destinations and the event ID stay unchanged. |
| Reset | Cancel pending work, restore the original example and selection, and clear stale feedback. Repeated resets are safe. |

Preserve the original fixture semantics unless the actual checkout has changed. People ops returns 204 in 86 ms. Audit trail returns 503 in 312 ms. Reporting times out after 5,000 ms and the outcome stays unknown. A timeout is not proof the receiver did nothing. Never invent an HTTP response for it. Restrict this guided recovery to the Audit trail example and preserve accurate product guidance for unknown outcomes. No automatic retries, guaranteed delivery, or implied publisher idempotency.

If the explorer also exposes replay, render the same shared state or link directly to the active replay. Use one canonical simulation per page. Distinguish starting a new event from replaying one delivery.

## Failure cases

Test double clicks, selection changes during a pending replay, reset mid-animation, a new publish before previous completion, component unmount and reduced motion. Guard delayed callbacks with the active run and delivery identity or cancel them. No duplicated attempts, old timers overwriting new results, lost keyboard focus or hidden mandatory actions. State transitions must work without WebGL and without animation timing. Assert the relevant IDs, untouched attempts, visible outcome and absence of outgoing demo traffic.
