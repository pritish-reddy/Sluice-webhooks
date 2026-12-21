#!/usr/bin/env bash
# Isolated Linux Docker smoke test. No published ports or project environment files.
set -euo pipefail
umask 077
image=${1:-sluice:batch06}
version=${2:-17.12}
pg_image=$(bash scripts/postgres-image.sh "$version")
work=$(mktemp -d)
network="sluice-smoke-$(openssl rand -hex 8)"
db="$network-db"
api="$network-api"
cleanup() {
    docker rm -fv "$api" "$db" >/dev/null 2>&1 || true
    docker network rm "$network" >/dev/null 2>&1 || true
    rm -rf -- "$work"
}
trap cleanup EXIT
trap 'exit 1' INT TERM

docker network create --internal "$network" >/dev/null
docker run --rm --read-only --network none "$image" python -c '
import os, pathlib, shutil, sys
from importlib.util import find_spec
assert os.geteuid() == 10001 and sys.version_info[:3] == (3, 15, 2)
assert find_spec("sluice") and find_spec("alembic")
assert not any(find_spec(name) for name in ("pytest", "mypy", "ruff"))
assert not shutil.which("uv") and not shutil.which("gcc")
assert not any(pathlib.Path("/app").rglob(".env*"))
assert not set(os.environ).intersection({"DATABASE_URL", "CLERK_SECRET_KEY", "SLUICE_WEBHOOK_ENCRYPTION_KEY", "SLUICE_CURSOR_SIGNING_KEY"})
print("Runtime package, UID 10001 and image configuration verified")
'
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=db \
    -addext subjectAltName=DNS:db -keyout "$work/server.key" -out "$work/server.crt" 2>/dev/null
export POSTGRES_PASSWORD DATABASE_URL DATABASE_SSL_CA_PEM PORT
export SLUICE_CURSOR_SIGNING_KEY SLUICE_WEBHOOK_ENCRYPTION_KEY
POSTGRES_PASSWORD=$(openssl rand -hex 32)
runtime=$(openssl rand -hex 32)
migration=$(openssl rand -hex 32)
DATABASE_SSL_CA_PEM=$(cat "$work/server.crt")
docker create --name "$db" --network "$network" --network-alias db --network-alias mismatch -e POSTGRES_PASSWORD \
    "$pg_image" sh -ec '
    chown postgres:postgres /tmp/server.key /tmp/server.crt
    chmod 600 /tmp/server.key
    exec docker-entrypoint.sh postgres -c ssl=on -c ssl_cert_file=/tmp/server.crt -c ssl_key_file=/tmp/server.key
    ' >/dev/null
docker cp "$work/server.key" "$db:/tmp/server.key"
docker cp "$work/server.crt" "$db:/tmp/server.crt"
docker start "$db" >/dev/null
sql() { docker exec -i "$db" psql -XqAt -U postgres -v ON_ERROR_STOP=1; }
for i in {1..60}; do
    if docker exec "$db" pg_isready -q -h 127.0.0.1 -U postgres; then break; fi
    sleep 1
done
[[ $(sql <<<"SHOW server_version") == "$version "* ]]
echo "Smoke database running PostgreSQL $version"
sql <<SQL
CREATE ROLE sluice_migrate LOGIN PASSWORD '$migration';
CREATE ROLE sluice_runtime LOGIN PASSWORD '$runtime';
SQL

PORT=$((20000 + RANDOM))
SLUICE_CURSOR_SIGNING_KEY=$(openssl rand -hex 32)
SLUICE_WEBHOOK_ENCRYPTION_KEY=$(openssl rand -base64 32 | tr '+/' '-_')
DATABASE_URL="postgresql+asyncpg://sluice_runtime:$runtime@mismatch/postgres"
docker run --rm --read-only --network "$network" -e DATABASE_URL -e DATABASE_SSL_CA_PEM "$image" python -c '
import asyncio, ssl
from sluice.core.config import Settings
from sluice.db.engine import Database

async def check():
    db = Database(Settings())
    try:
        async with db.engine.connect():
            raise AssertionError("TLS hostname mismatch was accepted")
    except ssl.SSLCertVerificationError:
        print("TLS rejected the wrong host")
    finally:
        await db.engine.dispose()

asyncio.run(check())
'
DATABASE_URL="postgresql+asyncpg://sluice_runtime:$runtime@db/postgres"
docker run --name "$api" -d --read-only --network "$network" \
    -e DATABASE_URL -e DATABASE_SSL_CA_PEM -e PORT \
    -e SLUICE_CURSOR_SIGNING_KEY -e SLUICE_WEBHOOK_ENCRYPTION_KEY \
    -e SLUICE_CLERK_ISSUER=https://identity.example \
    -e SLUICE_CLERK_PROVIDER_NAMESPACE=clerk_prod \
    -e SLUICE_CLERK_AUTHORIZED_PARTIES=https://sluice.site \
    -e SLUICE_CORS_ALLOWED_ORIGINS=https://sluice.site "$image" >/dev/null
probe() {
    docker exec -i "$api" python - "$1" "$2" <<'PYTHON'
import http.client, json, os, sys, time
path, expected = sys.argv[1:]
for attempt in range(40):
    try:
        conn = http.client.HTTPConnection("127.0.0.1", int(os.environ["PORT"]), timeout=6)
        conn.request("GET", path)
        response = conn.getresponse()
        break
    except ConnectionRefusedError:
        time.sleep(.25)
else:
    sys.exit("Server did not start")
assert str(response.status) == expected, (path, response.status)
rid = response.getheader("X-Request-ID")
assert rid and rid.startswith("req_")
body = json.load(response)
if response.status == 200:
    assert body == {"status": "ready" if path == "/ready" else "ok"}
else:
    assert body["request_id"] == rid
print(path, response.status)
PYTHON
}
probe /health 200
probe /ready 200
probe /docs 404
probe /v1/me 401
[[ $(sql <<<"SELECT to_regclass('sluice.alembic_version') IS NULL") == t ]]
[[ $(sql <<<"SELECT bool_and(ssl) FROM pg_stat_ssl JOIN pg_stat_activity USING(pid) WHERE usename='sluice_runtime'") == t ]]
echo "Database TLS verified. Application startup performed no migration."

DATABASE_URL="postgresql+asyncpg://sluice_migrate:$migration@db/postgres"
migrate() {
    docker run --rm --read-only --network "$network" -e DATABASE_URL -e DATABASE_SSL_CA_PEM "$image" "$@"
}
if migrate alembic upgrade head >"$work/refused" 2>&1; then
    echo "Missing production schema should prevent migration" >&2
    exit 1
fi
grep -q 'Production migrations require the private sluice schema' "$work/refused"
sql <<'SQL'
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA sluice AUTHORIZATION sluice_migrate;
REVOKE ALL ON SCHEMA sluice FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA sluice TO sluice_runtime;
SET ROLE sluice_migrate;
ALTER DEFAULT PRIVILEGES REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated, service_role;
SQL
migrate sh -ec 'alembic upgrade head && alembic current --check-heads && alembic check'
[[ $(sql <<<"SELECT version_num FROM sluice.alembic_version") == 0002 ]]
[[ $(sql <<<"SELECT count(*) FROM pg_tables WHERE schemaname='sluice'") == 13 ]]
[[ $(sql <<<"SELECT count(*) FROM pg_tables WHERE schemaname='public'") == 0 ]]
sql <<'SQL'
SET ROLE sluice_migrate;
REVOKE ALL ON ALL TABLES IN SCHEMA sluice FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA sluice FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA sluice TO sluice_runtime;
REVOKE ALL ON sluice.alembic_version FROM sluice_runtime;
GRANT DELETE ON sluice.endpoint_subscriptions TO sluice_runtime;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA sluice TO sluice_runtime;
SQL
for role in anon authenticated service_role; do
    if sql <<<"SET ROLE $role; SELECT 1 FROM sluice.users LIMIT 0" >"$work/denied" 2>&1; then
        echo "An API role has unexpected access" >&2
        exit 1
    fi
    grep -q "permission denied for schema sluice" "$work/denied"
done
echo "Synthetic Data API roles denied"
[[ $(sql <<<"SELECT has_table_privilege('sluice_runtime', 'sluice.users', 'SELECT') AND NOT has_schema_privilege('sluice_runtime','sluice','CREATE') AND NOT has_table_privilege('sluice_runtime','sluice.alembic_version','UPDATE')") == t ]]
probe /ready 200
docker stop "$db" >/dev/null
probe /health 200
probe /ready 503
docker stop --timeout 55 "$api" >/dev/null
docker logs "$api" >"$work/log" 2>&1
grep -q 'Application shutdown complete' "$work/log"
grep -q '"http.request.completed"' "$work/log"
if grep -qF -f <(printf '%s\n' "$runtime" "$migration" "$SLUICE_CURSOR_SIGNING_KEY" "$SLUICE_WEBHOOK_ENCRYPTION_KEY") "$work/log"; then
    echo "Fixture secret in logs" >&2
    exit 1
fi
echo "Dynamic port, outage, structured logs and SIGTERM cleanup verified"
