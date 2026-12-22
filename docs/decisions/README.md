# Architecture decisions

[Documentation](../README.md) / **Decisions**

These records distinguish proposed designs from decisions implemented in the repository.

| Record | Decision | Status | Revisit when |
| --- | --- | --- | --- |
| [001](0001-direct-delivery.md) | Direct delivery in a modular monolith | Accepted in the direct backend | Slow destinations dominate publication latency or committed work is stranded |
| [002](0002-tenant-isolation.md) | Workspace and recipient isolation | Accepted in the direct backend | A new data access path or tenant boundary appears |
| [003](0003-optional-contact-email.md) | Allow a user without a contact email | Accepted in `0001` | A verified address becomes mandatory before provisioning |
| [004](0004-managed-mvp.md) | Managed hosting and a single FastAPI authorization boundary | Accepted, deployment pending | Measured cost, recovery or latency warrants another host |
| [005](0005-dashboard-publication.md) | Generate publisher requests for server-side execution | Accepted in the console | Narrow, short-lived publication capabilities become available |
| [006](0006-public-https-destinations.md) | Allow public HTTPS destinations with DNS pinning | Accepted in direct delivery | Abuse, egress limits or production policy require a default host allowlist |

For a new record, describe the problem, alternatives, decision, cost and a test that could change the decision. Link the implementation and evidence when available. Supersede old decisions with a new record to preserve the reasoning.
