#!/usr/bin/env bash
# Local Linux/WSL only. Each target owns a private cluster and client configuration.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."

usage() { echo "Usage: bash scripts/postgres.sh dev|test start|stop|status" >&2; exit 2; }
[[ $# == 2 ]] || usage
case "$1" in
    dev) port=55432; config=.env ;;
    test) port=55433; config=.env.test ;;
    *) usage ;;
esac

bin=$(pg_config --bindir)
dir="$PWD/.pgdata/$1"
name="sluice_$1"
marker="$dir/.$name"
control=("$bin/pg_ctl" -D "$dir")
if [[ -e "$dir" && ! -f "$marker" ]]; then
    echo "Refusing to manage an unrecognized cluster at $dir" >&2
    exit 1
fi

case "$2" in
    stop) exec "${control[@]}" -m fast -w stop ;;
    status) exec "${control[@]}" status ;;
    start) ;;
    *) usage ;;
esac

if [[ ! -d "$dir" ]]; then
    if [[ -e "$config" || -L "$config" ]]; then
        echo "Refusing to overwrite $config. Preserve existing settings before setup." >&2
        exit 1
    fi
    "$bin/initdb" -D "$dir" --auth-local=peer --auth-host=scram-sha-256 \
        --encoding=UTF8 --locale=C --no-instructions
    cat >> "$dir/postgresql.conf" <<EOF
listen_addresses = '127.0.0.1'
port = $port
unix_socket_directories = '$dir'
password_encryption = 'scram-sha-256'
EOF
    touch "$marker"
fi

if ! "${control[@]}" status >/dev/null; then
    "${control[@]}" -l "$dir/server.log" -w start
fi

if [[ ! -f "$dir/.initialized" ]]; then
    set -C
    password=$(openssl rand -hex 32)
    "$bin/psql" -X -q -w -v ON_ERROR_STOP=1 -h "$dir" -p "$port" -U "$(id -un)" -d postgres <<SQL
CREATE ROLE $name LOGIN PASSWORD '$password';
CREATE DATABASE $name OWNER $name;
SQL
    {
        echo "DATABASE_URL=postgresql+asyncpg://$name:$password@127.0.0.1:$port/$name"
        echo "DATABASE_SSL_MODE=disable"
        if [[ "$1" == test ]]; then echo "SLUICE_ENVIRONMENT=test"; fi
    } > "$config"
    touch "$dir/.initialized"
fi
"$bin/pg_isready" -h 127.0.0.1 -p "$port" -U "$name" -d "$name"
