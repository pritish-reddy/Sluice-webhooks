# Product requirements

[Documentation](README.md) / **Product** · Draft v1

A small SaaS team needs to send webhooks without making support engineers reconstruct delivery history from application logs. Sluice should let a developer identify who was targeted, what each receiver returned and which action is safe next.

[Customer journey](#customer-journey) · [Acceptance criteria](#acceptance-criteria) · [Release limits](#release-limits)

[Day 01 acceptance](progress.md#day-01-acceptance) covers P01–P03. [Direct backend verification](testing.md#direct-delivery-checks) covers P04–P08 and P11. [Dashboard delivery views](frontend.md) run locally. Durable recovery remains planned.

## Customer journey

SignFlow manages agreements for HireStack and LegalFlow. Both subscribe to `document.completed`. When a HireStack agreement closes, only HireStack’s matching endpoints may receive it.

1. An engineer signs in, creates a workspace and receives its owner role.
2. The owner creates a backend credential. The full secret appears once.
3. The engineer registers HireStack, an approved destination and exact event subscriptions.
4. A test transmission lets the receiver check signature verification before any business event.
5. SignFlow publishes an event for HireStack. Support locates it by public ID and inspects each destination separately.
6. When a timeout occurs, the operator checks the receiver’s records before requesting a replay. Manual replay runs directly. Automatic recovery belongs to a later milestone.

## Acceptance criteria

| ID | Capability | Observable result | Milestone |
| --- | --- | --- | --- |
| P01 | Identity | Concurrent first requests for the same verified identity resolve to one user. | Foundation |
| P02 | Workspace | Creating a workspace creates exactly one owner. A failed membership insert leaves neither record. | Foundation |
| P03 | Authorization | A second workspace is absent from lists and concealed on direct access. | Foundation onward |
| P04 | Credentials | Revocation prevents subsequent requests. List responses exclude secrets. | Direct |
| P05 | Routing | Only enabled, matching destinations in the selected application receive a delivery. Zero matches still produces an event. | Direct |
| P06 | Acceptance | One failed delivery insert rolls back the entire publication. No HTTP request escapes. | Direct |
| P07 | Delivery history | One 204, one 503 and one timeout produce independent attempt records. | Direct |
| P08 | Receiver trust | The controlled receiver accepts an authentic body and rejects a changed body. | Direct |
| P09 | Recovery | Killing a worker leaves recoverable work and an inspectable attempt history. | Workers |
| P10 | Duplicate protection | Ten concurrent equivalent keyed publications produce one event. Changed content returns 409. | Recovery |
| P11 | Controlled replay | An owner can retry an eligible failed delivery without losing its identity or prior attempts. | Direct |
| P12 | Operability | A repeatable load run, outage drill and restoration record identify their revision and conditions. | Release |

## Release limits

**Direct delivery.** A successful publication means the event and obligations committed. Remote errors remain discoverable. An interruption can strand committed work. The hosted demo uses synthetic data and public HTTPS destinations. An empty `SLUICE_WEBHOOK_DESTINATIONS` permits any public hostname; operators can restrict all workspaces with exact URLs or hostname entries.

**Worker delivery.** The design adds durable scheduling, bounded attempts and operator recovery. Duplicate transmissions remain possible. Ordering, permanent receiver availability and exactly-once external effects are outside the contract.

**Excluded.** Billing, enterprise SSO, arbitrary payload transformations, unrestricted outbound traffic and a multi-region availability promise are outside the first release.

## How to evaluate the product

Measure time from sign-in to the first verified test webhook and time from a reported event ID to identification of a failed destination. Initial usability targets are five minutes and one minute respectively. Record trials separately from [system benchmarks](benchmarks.md). No trials have been recorded.

[Follow the workflow](workflow.md) · [Check the release plan](roadmap.md)
