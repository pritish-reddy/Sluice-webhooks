# Architecture decisions

[Documentation](../README.md) / **Decisions**

These records explain the proposed baseline. Acceptance and implementation are separate milestones.

| Record | Decision | Status | Revisit when |
| --- | --- | --- | --- |
| [001](0001-direct-delivery.md) | Direct delivery in a modular monolith | Proposed | Slow destinations dominate publication latency or committed work is stranded |
| [002](0002-tenant-isolation.md) | Workspace and recipient isolation | Proposed | A new data access path or tenant boundary appears |

For a new record, describe the problem, alternatives, decision, cost and a test that could change the decision. Link the implementation and evidence when available. Supersede old decisions with a new record to preserve the reasoning.
