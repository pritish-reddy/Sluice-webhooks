# ADR 002 · Scope delivery to a recipient

[Decisions](README.md) · Accepted in the direct backend

## Context

SignFlow has two customers subscribed to the same event type. Both belong to one workspace. Validating the workspace alone would allow a HireStack event to reference a LegalFlow destination.

## Decision

Choose the workspace from a verified credential or checked membership. Select the recipient inside that workspace. Require both the event and endpoint references on a delivery to include the same workspace and application keys. Enforce these pairs with [composite foreign keys](../database.md#ownership-constraints).

| Alternative | Trade-off |
| --- | --- |
| Independent foreign keys for event and endpoint | Both rows may exist while belonging to different customers |
| Service checks alone | A new writer can omit an ownership check |
| Scoped reads and composite references | Extra index storage and wider keys, with database rejection of invalid relationships |

## Consequence and test

Foreign keys enforce allowed relationships. Reads still require an authorized workspace filter. Test both an invalid direct insert between recipients and an API read by a different workspace. Include listings, counts and histories. Evaluate row-level security separately before enabling it on pooled connections.
