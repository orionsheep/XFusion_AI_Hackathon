#!/usr/bin/env bash
set -euo pipefail

CONTROLLER="http://127.0.0.1:8080"
TEMPLATE="fastapi-celery-redis-postgres"
EXECUTOR="Ssh"
DO_EXECUTE=false
I_UNDERSTAND=false

while [[ $# -gt 0 ]]; do
  case "$1" in
    --controller) CONTROLLER="$2"; shift 2 ;;
    --template) TEMPLATE="$2"; shift 2 ;;
    --executor) EXECUTOR="$2"; shift 2 ;;
    --execute) DO_EXECUTE=true; shift ;;
    --i-understand) I_UNDERSTAND=true; shift ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

if [[ "$DO_EXECUTE" != "true" || "$I_UNDERSTAND" != "true" ]]; then
  cat >&2 <<'MSG'
This script can request an Ops-mode real deployment, but it defaults to no-op.
Pass both --execute and --i-understand to send dry_run=false.
MSG
  exit 0
fi

curl -sS -X POST "${CONTROLLER%/}/api/deployments/from-template" \
  -H 'Content-Type: application/json' \
  -d @- <<JSON
{
  "template_id": "$TEMPLATE",
  "name": "stage6-fastapi-celery-ops",
  "variables": {"project": "fastapi-celery-demo"},
  "target_overrides": {},
  "dry_run": false,
  "executor": "$EXECUTOR",
  "permission_mode": "ops",
  "confirm_danger": false
}
JSON
echo
