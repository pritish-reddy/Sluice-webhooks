# Customer workflow

[Documentation](README.md) / **Integration** · Direct API walkthrough

SignFlow wants to notify HireStack whenever an offer is signed. Use a synthetic agreement and a controlled receiver for the first integration. The hosted demo is pending.

## Prepare a destination

| Step | Developer action | Evidence to keep |
| --- | --- | --- |
| 1 | Sign in and create the SignFlow workspace. | Public workspace UUID and owner role |
| 2 | Create a credential for the publishing backend. | Credential label and public ID. Store the secret in a secret manager. |
| 3 | Register HireStack with external reference `cus_1001`. | Application UUID |
| 4 | Register the HR destination and subscribe to `document.completed`. | Endpoint UUID and enabled state |
| 5 | Configure its signing secret on the receiver. Send a test event. | Verified signature and recorded test ID |

The dashboard uses a human session. The publisher uses its workspace credential. The receiver holds only its endpoint signing material.

## Follow one publication

```mermaid
flowchart TD
    A["Offer signed"] --> B["Publish for HireStack"]
    B --> C{"Matching endpoints?"}
    C -->|"None"| D["Persist event with zero deliveries"]
    C -->|"Three"| E["Commit event plus three deliveries"]
    E --> F["HR acknowledges"]
    E --> G["Audit returns 503"]
    E --> H["Analytics times out"]
    G --> I["Inspect attempt history"]
    H --> I
```

1. Publish the [example event](api.md#publish-an-event). Save the event UUID. A 201 confirms creation.
2. Read the event’s deliveries. Identify which endpoint acknowledged and which require investigation.
3. Inspect the attempts for each affected delivery. Compare the HTTP status, error category and elapsed time. A timeout can have no status code.
4. Give the relevant delivery UUID to the receiver operator. They can locate it using the `webhook-id` header without sharing the payload.
5. After confirming receiver safety, replay only the eligible delivery. Preserve the earlier attempts.

## Troubleshoot from evidence

| Symptom | Check first | Safe next step |
| --- | --- | --- |
| No event ID returned | Did the connection fail before or after the request was sent? | Check history. Reuse the original idempotency key only when the feature is supported. |
| Event has zero deliveries | Application, exact event type and enabled destinations at publication time | Correct configuration and send a synthetic test. New subscriptions do not rewrite history. |
| Receiver returned 401 | Verification timestamp, endpoint secret version and original request bytes | Compare redacted diagnostics with the [receiver guide](webhooks.md). |
| Received 204 but HR remains unchanged | Receiver’s internal processing record | Ask the receiver for the business outcome. Avoid blind resends. |
| Timeout after receiver commit | Stable delivery ID in receiver storage | Confirm deduplication before a controlled retry. |

[API contract](api.md) · [Failure handling](reliability.md)


## Publish from a terminal

Use a private shell with tracing disabled and a previously issued publisher credential. Obtain the public application UUID from the [management API](api.md#direct-webhook-api). These Bash commands pass authorization through standard input and avoid printing the secret.

```bash
api=http://localhost:8000/v1
read -rp 'Application UUID: ' application
read -rsp 'Publisher key: ' publisher
printf '\n'
printf 'Authorization: Bearer %s\n' "$publisher" |
  curl --fail-with-body -sS -H @- -H 'Content-Type: application/json' \
    --data "{\"application_id\":\"$application\",\"type\":\"document.completed\",\"data\":{\"document_id\":\"demo\"}}" \
    "$api/events"
unset publisher
```

Check service connectivity independently with `curl -fsS http://localhost:8000/ready`. Use a human session for history. Publishing credentials cannot read delivery records.
