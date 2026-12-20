# Copilot instructions for Sluice

- Read `AGENTS.md`, the relevant nested `AGENTS.md`, and `docs/progress.md` before work.
- Consult `docs/architecture.md`, `docs/api.md`, `docs/http-infrastructure.md`, `docs/security.md`, `docs/testing.md`, and `docs/contributing.md` for the active contract. Check `docs/roadmap.md` before expanding scope.
- Inspect Git status and preserve unrelated work. Keep changes inside the current milestone.
- Preserve tenant isolation, public UUIDs, transaction boundaries, and "commit before outbound I/O" behavior.
- Use the existing `uv`, Ruff, strict mypy, pytest, and pre-commit conventions. Run Python checks from the root and npm checks in `web/`. Follow one coordinated workflow across both packages.
- Add isolated, meaningful tests. Do not inspect credentials or modify PostgreSQL resources outside documented disposable test targets.
- Update only affected documentation and never claim unverified deployed behavior. Keep handoffs concise and include actual check results.
