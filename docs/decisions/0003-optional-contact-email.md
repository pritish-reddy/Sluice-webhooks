# ADR 003 · Allow users without a contact email

[Decisions](README.md) · Accepted in [revision `0001`](../../migrations/versions/0001_identity_and_workspace_foundation.py)

## Context

The original design required an email at first sign-in. [Clerk's default session claims](https://clerk.com/docs/guides/sessions/session-tokens#default-claims) identify the issuer and subject without guaranteeing a contact address. A required email would make provisioning depend on an additional trusted profile lookup that could still return no address.

## Decision

Make [`users.email`](../database.md#users) nullable and non-unique. Leave it null until a trusted source supplies a contact address. Never invent an address, authenticate by email or merge users who share one.

Resolve identity using a server-controlled namespace for exactly one trusted issuer and its verified subject. Keep `uq_auth_identity_provider` on that pair. Adding an issuer column would duplicate that mapping while the one-issuer rule holds.

## Consequence and test

Any feature that needs a verified contact address must check for it separately. [PostgreSQL tests](../../tests/integration/test_foundation.py) allow an absent address and two profiles sharing one address. They reject duplicate subjects within a namespace and allow the same subject in different namespaces. Real token verification was pending at adoption. See the [subsequent local evidence](../progress.md#local-evidence).

Revisit the requirement if every supported sign-in path guarantees a verified contact address and existing nulls can be backfilled from a trusted source.
