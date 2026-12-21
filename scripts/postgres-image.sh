#!/usr/bin/env bash
# Shared pins for the guarded integration cluster and isolated TLS image checks.
set -eu
case "$1" in
    17.12) echo "postgres:17.12-bookworm@sha256:b05ed042e6779f57c6a9b67eb475035c254a7ac8b6dfb1280491aa5bd83da3b8" ;;
    18.7) echo "postgres:18.7-bookworm@sha256:d010eedf02d9fddccef1645e12d6ea4154b2b412606e130bc2149740613fcbc0" ;;
    *) echo "Unsupported PostgreSQL test version" >&2; exit 2 ;;
esac
