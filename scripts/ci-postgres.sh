#!/usr/bin/env bash
# Run exclusively in a clean CI checkout. Never reuse a local cluster or settings.
set -euo pipefail
umask 077
if [[ -e .env.test || -L .env.test || -e .env || -d .pgdata ]] ||
   compgen -e | grep -E '^(DATABASE_|SLUICE_|UV_ENV_FILE)' >/dev/null; then
    echo "Refusing a checkout with existing database or application settings" >&2
    exit 1
fi
db="sluice-ci-$(openssl rand -hex 8)"
export POSTGRES_PASSWORD
POSTGRES_PASSWORD=$(openssl rand -hex 32)
password=$(openssl rand -hex 32)
set -C
{
    echo "SLUICE_ENVIRONMENT=test"
    echo "DATABASE_SSL_MODE=disable"
    echo "DATABASE_URL=postgresql+asyncpg://sluice_test:$password@127.0.0.1:55433/sluice_test"
} >.env.test
cleanup() {
    docker rm -fv "$db" >/dev/null 2>&1 || true
    rm -f .env.test
}
trap cleanup EXIT
trap 'exit 1' INT TERM

# Port translation alone would fail inet_server_port() in the existing guards.
docker run -d --name "$db" -p 127.0.0.1:55433:55433 -e POSTGRES_PASSWORD -e PGPORT=55433 \
    postgres:18.7-bookworm@sha256:d010eedf02d9fddccef1645e12d6ea4154b2b412606e130bc2149740613fcbc0 \
    postgres -p 55433 >/dev/null
for i in {1..60}; do
    if docker exec "$db" pg_isready -q -h 127.0.0.1 -p 55433 -U postgres; then break; fi
    sleep 1
done
docker exec -i "$db" psql -Xq -U postgres -v ON_ERROR_STOP=1 <<SQL
CREATE ROLE sluice_test LOGIN PASSWORD '$password';
CREATE DATABASE sluice_test OWNER sluice_test;
SQL
uv run --locked --env-file .env.test python - <<'PYTHON'
import asyncio
from sluice.core.config import Settings
from sluice.db.engine import Database
from tests.integration.portal import verify_target

async def check():
    db = Database(Settings())
    try:
        async with db.engine.connect() as conn:
            await verify_target(conn)
    finally:
        await db.engine.dispose()

asyncio.run(check())
PYTHON
uv run --locked --env-file .env.test alembic upgrade head
uv run --locked --env-file .env.test alembic current --check-heads
uv run --locked --env-file .env.test alembic check
uv run --locked pytest -q --cov=sluice --cov-report=term-missing --cov-fail-under=97 --junitxml=build/pytest.xml
uv run --locked python - <<'PYTHON'
from xml.etree import ElementTree

cases = ElementTree.parse("build/pytest.xml").findall(".//testcase")
assert not any(case.find("skipped") is not None for case in cases), "Unexpected skipped tests"
for suite in ("unit", "api", "integration"):
    count = sum(case.get("classname", "").startswith("tests." + suite + ".") for case in cases)
    assert count, f"No {suite} tests collected"
    print(suite, count)
PYTHON
