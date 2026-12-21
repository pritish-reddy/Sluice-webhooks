# Receiving signed webhooks

[Documentation](README.md) / **Integration** · Direct receiver contract

A receiver needs two answers before acting. Did the expected sender authenticate these exact bytes? Has this logical delivery already produced the business change?

## Example transmission

The [published event](api.md#publish-an-event) becomes one request per matching destination. The example deliberately omits a usable signature.

```http
POST /webhooks HTTP/1.1
Content-Type: application/json
webhook-id: 66640f8c-8dd6-47ab-8295-e70c13a269c3
webhook-timestamp: <unix-seconds>
webhook-signature: v1,<base64-signature>
```

```json
{
  "id": "301ba785-7134-48e3-a937-9b371bceaa21",
  "type": "document.completed",
  "data": {"document_id": "doc_123"}
}
```

| Value | Across manual replay | Purpose |
| --- | --- | --- |
| Body `id` | Same for all destinations of the event | Correlate a business event |
| `webhook-id` | Same for the selected endpoint | Deduplicate transmissions |
| Attempt number | Increases in Sluice history | Diagnose individual executions |
| Timestamp and signature | Calculated at send time | Bind identity, freshness and body to the request |

## Verification sequence

![Sign delivery ID, periods, timestamp and original body bytes with the endpoint key. The receiver checks freshness, signature and delivery identity.](assets/diagrams/hmac-signing.svg)

Sluice uses the [Standard Webhooks specification](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md) using HMAC-SHA256 and an established verifier. The sender and loopback receiver use the locked `standardwebhooks` library. The signing secret contains a `whsec_` prefix and a base64-encoded random 32-byte key. Rotation immediately retires the old key. Coordinate receiver updates before resuming sends.

1. Bound the request size. Preserve the raw body before parsing JSON.
2. Use the endpoint’s configured secret and the original headers. Verify the signed input consisting of the webhook ID, a period, the timestamp, a period and the exact body bytes. Enforce a bounded timestamp tolerance.
3. Reject missing, invalid or stale authentication before any business write. Keep secrets out of error responses.
4. Validate the event type and payload. Atomically claim the delivery ID and persist the business effect or a durable inbox record. A unique constraint must arbitrate concurrent duplicates.
5. Acknowledge with 2xx after durable acceptance. A verified duplicate of an already committed operation may be acknowledged again.

For external effects such as issuing an email, an inbox record alone does not make the external call atomic. Use a downstream idempotency key or another durable handoff. Keep deduplication records through the full replay window.

## Local receiver

Run `uv run --locked pytest -q tests/integration/test_receiver.py` with the [disposable cluster](contributing.md#local-postgresql) running. This creates an isolated schema, binds a temporary loopback listener, rotates a synthetic key and sends an actual signed HTTP request. It tests both tampering and duplicate suppression without public network access.

For manual receiver development run `uv run --locked python -m sluice.webhooks.receiver`. Enter a synthetic signing secret at its hidden prompt. The [example](../src/sluice/webhooks/receiver.py) listens on `127.0.0.1:9090`, verifies within five minutes and commits an SQLite inbox keyed by delivery UUID in ignored `receiver.sqlite3`. Use only synthetic data. The listener is a test fixture. Normal development and production senders reject this loopback URL. Use the integration test for local end-to-end execution. Do not expose the example on the internet.

## Receiver test cases

| Input | Expected behavior |
| --- | --- |
| Authentic request | One durable acceptance |
| Changed body, ID or timestamp with original signature | Reject, zero writes |
| Stale, correctly signed request | Reject under freshness policy |
| Two valid attempts for one delivery | One logical effect |
| Failure before receiver commit | No success acknowledgement |

[Try the timeout drill](testing.md#receiver-commits-before-timeout) · [Read the delivery policy](reliability.md)
