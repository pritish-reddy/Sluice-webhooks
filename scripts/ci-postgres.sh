#!/usr/bin/env bash
# Run exclusively in a clean CI checkout. Never reuse a local cluster or settings.
set -euo pipefail
umask 077
version=${1:-18.7}
pg_image=$(bash scripts/postgres-image.sh "$version")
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
    "$pg_image" \
    postgres -p 55433 >/dev/null
for i in {1..60}; do
    if docker exec "$db" pg_isready -q -h 127.0.0.1 -p 55433 -U postgres; then break; fi
    sleep 1
done
docker exec -i "$db" psql -Xq -U postgres -v ON_ERROR_STOP=1 <<SQL
CREATE ROLE sluice_test LOGIN PASSWORD '$password';
CREATE DATABASE sluice_test OWNER sluice_test;
SQL
uv run --locked --env-file .env.test python - "$version" <<'PYTHON'
import asyncio
import sys
from sqlalchemy import text
from sluice.core.config import Settings
from sluice.db.engine import Database
from tests.integration.portal import verify_target

async def check():
    db = Database(Settings())
    try:
        async with db.engine.connect() as conn:
            await verify_target(conn)
            version = (await conn.scalar(text("SHOW server_version"))).split()[0]
            assert version == sys.argv[1], version
            assert not await conn.scalar(text("SELECT count(*) FROM pg_tables WHERE schemaname='public'"))
            print("Verified empty disposable database on PostgreSQL", version)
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

# Independently verify that the integration fixtures released all schema and pool state.
remaining=$(docker exec -i "$db" psql -XqAt -U postgres -d sluice_test -v ON_ERROR_STOP=1 <<'SQL'
SELECT (SELECT count(*) FROM pg_namespace WHERE nspname LIKE 'test_%')
     + (SELECT count(*) FROM pg_stat_activity
        WHERE datname = current_database() AND pid <> pg_backend_pid() AND backend_type = 'client backend');
SQL
)
[[ "$remaining" == 0 ]] || { echo "Residual integration schemas or clients" >&2; exit 1; }
echo "No leftover integration schemas or clients"
