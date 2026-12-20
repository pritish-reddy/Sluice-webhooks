# Architecture decisions

[Documentation](../README.md) / **Decisions**

These records distinguish proposed designs from decisions implemented in the repository.

| Record | Decision | Status | Revisit when |
| --- | --- | --- | --- |
| [001](0001-direct-delivery.md) | Direct delivery in a modular monolith | Proposed | Slow destinations dominate publication latency or committed work is stranded |
| [002](0002-tenant-isolation.md) | Workspace and recipient isolation | Proposed | A new data access path or tenant boundary appears |
| [003](0003-optional-contact-email.md) | Allow a user without a contact email | Accepted in `0001` | A verified address becomes mandatory before provisioning |

The [MVP hosting direction](../architecture.md#dashboard-and-hosting) is a planning decision. Revisit it after measuring cross-service latency and connection limits during deployment verification.

For a new record, describe the problem, alternatives, decision, cost and a test that could change the decision. Link the implementation and evidence when available. Supersede old decisions with a new record to preserve the reasoning.
