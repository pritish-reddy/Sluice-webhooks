# Changelog

Changes to Sluice are recorded here. This changelog starts with the first public MVP.

## [0.1.0] - 2026-12-21

### Added

- Clerk sign-in and multi-tenant workspaces with membership-scoped access.
- Workspace publisher API keys, applications, approved endpoints and event subscriptions.
- Event publishing with direct signed webhook delivery.
- Event, delivery and attempt history, workspace overview, and owner-initiated manual replay.
- A Next.js dashboard, public website and developer documentation.
- A non-root Docker image and GitHub Actions verification for PostgreSQL 17.12 and 18.7, the frontend, and the production image.

### Verified

- Production cleanup checks on the recorded revision, including 235 backend tests per PostgreSQL version, migration reversal and reapplication, schema drift checks, and Docker runtime checks.
- Frontend tests, production build and Chromium checks. See the [verification record](docs/testing.md#production-cleanup) for exact results and revision.

### Limitations

- Delivery runs directly during the publishing request. There is no outbox, automatic retry, distributed worker or durable automatic recovery.
- Publisher idempotency is not implemented. A process interruption can leave committed delivery work unfinished; use history to investigate before manual replay.
