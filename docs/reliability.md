# Delivery guarantees and recovery

[Documentation](README.md) / **Reliability** · Implemented direct path and future recovery

The publisher knows whether it received a creation response. Sluice knows which HTTP responses it observed. The receiver knows what it committed. These records can disagree after a network interruption.

## Guarantees by milestone

| Property | Direct baseline | Worker and recovery milestones |
| --- | --- | --- |
| Acceptance | One transaction for event and selected deliveries | Include durable outbox records |
| Dispatch | One direct attempt per eligible delivery plus explicit owner replay | Recover pending work and tolerate duplicate queue messages |
| Duplicate publications | Possible | Application-scoped idempotency when a key is supplied |
| Failure handling | Record failures and unknowns for review | Bound retries, quarantine exhausted work and allow controlled replay |
| Ordering | Unspecified | Unspecified |

A successful delivery is an observed HTTP 2xx. The direct executor makes no automatic retry after an outage. Receivers must tolerate duplicates. Sluice cannot recover events never submitted by the publisher.

## Delivery state

![One delivery keeps its identity. It records a failed 503 attempt and a successful 200 attempt after owner replay.](assets/diagrams/failure-and-replay.svg)

The baseline uses pending, delivering, delivered, failed and unknown. A crash may leave a stale delivering row until reconciliation. The recovery stage adds scheduled work and dead-letter handling. No automatic transition leaves delivered.

The [recorded 503 and 200 attempts](evidence.md#delivery-replay) show one delivery with a manual replay. The diagram depicts that example. Other outcomes below can leave a delivery failed or unknown.

## Outcome policy

| Observation | Record | Recovery stage |
| --- | --- | --- |
| 2xx, including 202 | Acknowledged | Stop |
| 3xx | Redirect refused | Review destination. Never follow automatically. |
| 400, 401, 403, 404, 410 | HTTP error | Inspect configuration before replay |
| 408, 429 or 5xx | Eligible transient failure | Back off within a finite budget. Respect bounded receiver guidance. |
| Connection timeout or missing response | Transport error with possible uncertainty | Expect duplicate effects. Preserve ID and check receiver safety. |
| Destination blocked or secret revoked | Policy refusal | Stop until configuration is safe |

For future automatic retries, use capped exponential backoff with jitter. Decide and publish the attempt count, deadline, retention and replay window before enabling recovery. Record unfinished attempts separately from observed timeouts.

## Replay rules

A workspace owner may directly replay a failed or unknown delivery. Reconcile uncertain effects first. The service validates the URL, reloads membership, locks the delivery, checks state and attempt number, active application, enabled endpoint, unchanged destination and current secret. It commits a new processing attempt with actor and reason, then transmits the original bytes and delivery UUID with a fresh timestamp and signature. A replay within the same second can wait for the next signing second. Previous attempts remain intact.

The direct request waits up to 30 seconds for dispatch. The response reports an observed result. A timeout can leave the remote effect unknown. A process exit or cancellation can strand pending deliveries or a delivering row with a processing attempt. Inspect and reconcile with the receiver. No automated reclaim, replay of unfinished claims, durable scheduling or guaranteed delivery exists. A pre-claim policy refusal can leave a failed delivery with zero attempts. A claimed attempt records execution intent even when DNS or transport fails before any bytes arrive.

[Failure drills](testing.md) · [Operational response](operations.md)
