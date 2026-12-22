# Customer workflow

[Documentation](README.md) / **Integration** · Direct API walkthrough

SignFlow wants to notify HireStack whenever an offer is signed. Use a synthetic agreement and a controlled receiver for the first integration. The [hosted console](https://sluice.site/dashboard) accepts public HTTPS destinations by default. An optional operator allowlist can restrict destinations by exact URL or hostname. Use a receiver you control and synthetic payloads when testing.

## Prepare a destination

| Step | Developer action | Evidence to keep |
| --- | --- | --- |
| 1 | Sign in and create the SignFlow workspace. | Public workspace UUID and owner role |
| 2 | Create a credential for the publishing backend. | Credential label and public ID. Store the secret in a secret manager. |
| 3 | Register HireStack with external reference `cus_1001`. | Application UUID |
| 4 | Register the HR destination and subscribe to `document.completed`. | Endpoint UUID and enabled state |
| 5 | Configure its signing secret on the receiver. Send a test event. | Verified signature and recorded test ID |

The dashboard uses a human session. The publisher uses its workspace credential. The receiver holds only its endpoint signing material.

From the console, open [Applications](assets/screenshots/applications.webp), then inspect the application's [endpoint list](assets/screenshots/endpoints.webp). The [playground](assets/screenshots/api-playground.webp) explains the request before you send it from your server.

## Follow one publication

Suppose three HireStack endpoints subscribe to `document.completed`. The following outcomes illustrate one publication. The [recorded replay](evidence.md#delivery-replay) shows a separate real attempt history.

| Endpoint | Observed result | Decision |
| --- | --- | --- |
| HR | 204 | Leave this delivery closed. |
| Audit | 503 | Resolve the receiver issue and check duplicate protection before owner replay. |
| Analytics | Timeout | Check the receiver inbox for the delivery ID before taking action. |

If Audit succeeds on replay, the history shows one event, three deliveries and four attempts. A different application subscribed to the same type receives nothing.

1. Publish the [example event](api.md#publish-an-event). Save the event UUID. A 201 confirms creation.
2. Read the event’s deliveries. Identify which endpoint acknowledged and which require investigation.
3. Inspect the attempts for each affected delivery. Compare the HTTP status, error category and elapsed time. A timeout can have no status code.
4. Give the relevant delivery UUID to the receiver operator. They can locate it using the `webhook-id` header without sharing the payload.
5. After confirming receiver safety, replay only the eligible delivery. Preserve the earlier attempts.

## Troubleshoot from evidence

| Symptom | Check first | Safe next step |
| --- | --- | --- |
| No event ID returned | Did the connection fail before or after the request was sent? | Check application history. Each resubmission can create another event. |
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
