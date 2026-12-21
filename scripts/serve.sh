#!/bin/sh
set -eu
if [ "$SLUICE_ENVIRONMENT" != production ]; then
    echo "The release image requires production mode." >&2
    exit 1
fi
# The provider terminates TLS. Ignore untrusted forwarding headers.
exec uvicorn sluice.main:build_app --factory --host 0.0.0.0 --port "${PORT:-8000}" \
    --workers 1 --no-proxy-headers --no-access-log --limit-concurrency 64 \
    --timeout-graceful-shutdown 45
