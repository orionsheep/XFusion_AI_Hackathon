#!/usr/bin/env bash
set -euo pipefail

CONTROLLER_URL="${CONTROLLER_URL:-http://127.0.0.1:8080}"

for path in \
  /health \
  /api/fleet/summary \
  /api/hosts \
  /api/events \
  /api/incidents
do
  echo "== $CONTROLLER_URL$path =="
  curl -sS "$CONTROLLER_URL$path"
  echo
done
