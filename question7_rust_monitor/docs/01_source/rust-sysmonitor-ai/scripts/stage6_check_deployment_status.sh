#!/usr/bin/env bash
set -euo pipefail

CONTROLLER="http://127.0.0.1:8080"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --controller) CONTROLLER="$2"; shift 2 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

for path in \
  /health \
  /api/controller/status \
  /api/deployment-templates \
  /api/deployments \
  /api/tasks \
  /api/audit \
  /api/fleet/summary
do
  echo "==== $path ===="
  curl -sS "${CONTROLLER%/}$path"
  echo
done
