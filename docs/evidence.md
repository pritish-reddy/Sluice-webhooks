# Product captures and engineering evidence

Use the [automated verification record](testing.md#production-cleanup) for results tied to cleanup revision `d49f5bd`. This page explains what the owner’s production checks and screenshots show. Some captures predate the cleanup revision.

## Product tour

| Capture | What it shows |
| --- | --- |
| [Landing page](assets/screenshots/landing-page.webp) | Desktop product introduction |
| [Dashboard](assets/screenshots/dashboard.webp) | Workspace activity and delivery totals, with identity and workspace details masked |
| [Applications](assets/screenshots/applications.webp) | An active HireStack application |
| [Endpoints](assets/screenshots/endpoints.webp) | An enabled destination and its subscription count, with the URL masked |
| [Publishing playground](assets/screenshots/api-playground.webp) | Request generation for a backend, with private sample fields and the API host masked |
| [Events](assets/screenshots/events.webp) | Publication history and filters before the history layout fix |
| [Delivery trends](assets/screenshots/delivery-history.webp) | Overview chart for delivery outcomes. The filename predates this caption. |
| [Developer guides](assets/screenshots/api-documentation.webp) | Introduction, search and guide navigation |
| [Mobile view](assets/screenshots/mobile-view.webp) | Public landing page at phone width |

## Delivery and routing

The owner confirmed receiving a synthetic `sluice.test` webhook and a `document.completed` event sent through the publisher API. The capture shows the synthetic request. The ID and payload details are masked.

![Receiver inspector showing a synthetic sluice.test request](assets/engineering/webhook-received.png)

A `document.deleted` publication produced zero matches for an endpoint subscribed to `document.completed`. This capture shows the saved event and the empty destination list.

![Document deleted event detail shows No destinations matched](assets/engineering/subscription-filtering.webp)

### Delivery replay

The owner configured a receiver to respond with 503, then restored 200 and replayed the failed delivery. The two displayed attempts are part of the same delivery. These observed response codes say what the receiver returned. [Replay rules](reliability.md#replay-rules)

![Delivery attempt history containing the failed 503 and successful 200 attempts](assets/screenshots/delivery-replay.webp)

### Signature verification

The authentic request passed verification. Adding one byte to the payload caused verification to fail. [Receiver contract](webhooks.md#verification-sequence)

<img src="assets/engineering/signature-verification.png" width="445" alt="Authentic webhook accepted and modified payload rejected">

## Authorization and revocation

A cross-workspace publication returned **404**. After revocation, an attempt to publish with the revoked key returned **401**. The captures preserve the status and error details with request-specific values masked.

<img src="assets/engineering/tenant-isolation.png" width="690" alt="HTTP 404 for publishing to an application owned by another workspace">

<img src="assets/engineering/key-revocation.png" width="690" alt="HTTP 401 for a revoked publisher credential">

## Release evidence

The owner reported Google and GitHub sign-in, migration head `0002`, verified runtime database permissions, Railway readiness, Vercel deployment and custom domain access. The deployment capture shows a healthy replica at the time it was taken. The Actions capture illustrates the job layout. Use the [actual cleanup run](https://github.com/pritish-reddy/Sluice-webhooks/actions/runs/50813701976) to verify the four job results tied to that revision.

<img src="assets/engineering/deployment-health.png" width="620" alt="A Railway deployment with one running and healthy replica">

<img src="assets/engineering/github-actions.png" width="245" alt="Passing frontend, production image and PostgreSQL matrix jobs in GitHub Actions">

## Capture notes

Opaque masks in commit `96abbf5` cover private fields in eight images. The lossless copies preserve all pixels outside the masks. The originals still exist in older Git revisions. Replace the previously exposed receiver URL if it remains active.

Recapture `events.webp` from the updated authenticated Events view so it shows Open, Apply filters and Reset together. Capture Deliveries at phone and desktop widths to show the updated filter layout. The existing `delivery-history.webp` illustrates trends, so a new capture is needed for a walkthrough showing the listing itself. The recorded replay attempt screenshot can remain as historical evidence. Use a demo workspace and controlled receiver, and leave credentials, account details, addresses and private payloads outside the frame.
