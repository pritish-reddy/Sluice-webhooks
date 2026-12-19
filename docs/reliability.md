# Delivery guarantees and recovery

[Documentation](README.md) / **Reliability** · Design targets

The publisher knows whether it received a creation response. Sluice knows which HTTP responses it observed. The receiver knows what it committed. These records can disagree after a network interruption.

## Guarantees by milestone

| Property | Direct baseline | Worker and recovery milestones |
| --- | --- | --- |
| Acceptance | One transaction for event and selected deliveries | Include durable outbox records |
| Dispatch | One planned attempt per delivery | Recover pending work and tolerate duplicate queue messages |
| Duplicate publications | Possible | Application-scoped idempotency when a key is supplied |
| Failure handling | Expose errors and uncertain outcomes | Bound retries, quarantine exhausted work and allow controlled replay |
| Ordering | Unspecified | Unspecified |

A successful delivery is an observed HTTP 2xx. A permanent outage can exhaust retries without delivery. Receivers must tolerate duplicates. Sluice cannot recover events never submitted by the publisher.

## Delivery state

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> delivering : claim
    delivering --> delivered : HTTP 2xx
    delivering --> failed : terminal error
    delivering --> unknown : uncertain outcome
    delivering --> retry_scheduled : transient error
    unknown --> retry_scheduled : eligible recovery
    retry_scheduled --> delivering : due
    delivering --> dead_lettered : budget exhausted
    failed --> pending : approved replay
    dead_lettered --> pending : approved replay
    unknown --> pending : approved replay
```

The baseline uses pending, delivering, delivered, failed and unknown. A crash may leave a stale delivering row until reconciliation. The recovery stage adds scheduled work and dead-letter handling. No automatic transition leaves delivered.

## Outcome policy

| Observation | Record | Recovery stage |
| --- | --- | --- |
| 2xx, including 202 | Acknowledged | Stop |
| 3xx | Redirect refused | Review destination. Never follow automatically. |
| 400, 401, 403, 404, 410 | HTTP error | Inspect configuration before replay |
| 408, 429 or 5xx | Eligible transient failure | Back off within a finite budget. Respect bounded receiver guidance. |
| Connection timeout or missing response | Transport error with possible uncertainty | Expect duplicate effects. Preserve ID and check receiver safety. |
| Destination blocked or secret revoked | Policy refusal | Stop until configuration is safe |

Use capped exponential backoff with jitter. Decide and publish the attempt count, deadline, retention and replay window before enabling recovery. Record unfinished attempts separately from observed timeouts.

## Replay rules

Require a workspace owner, an eligible state and a fresh authorization check. Preserve the original event, delivery ID and previous attempts. Record actor, time and reason. Reject duplicate replay claims. Recheck the approved destination and secret status before transmitting. A changed URL must never silently receive an old event.

The [schema review](database.md#design-review) identifies prerequisites for these rules. Keep queue transport failures distinct from customer deliveries that exhaust the application retry policy.

[Failure drills](testing.md) · [Operational response](operations.md)
