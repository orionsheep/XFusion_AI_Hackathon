#!/usr/bin/env bash
set -euo pipefail

CONTROLLER="http://127.0.0.1:8080"
TEMPLATE="fastapi-celery-redis-postgres"
EXECUTOR="Ssh"
PERMISSION_MODE="safe"
NAME="stage6-fastapi-celery-dryrun"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --controller) CONTROLLER="$2"; shift 2 ;;
    --template) TEMPLATE="$2"; shift 2 ;;
    --executor) EXECUTOR="$2"; shift 2 ;;
    --permission-mode) PERMISSION_MODE="$2"; shift 2 ;;
    --name) NAME="$2"; shift 2 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

curl -sS -X POST "${CONTROLLER%/}/api/deployments/from-template" \
  -H 'Content-Type: application/json' \
  -d @- <<JSON
{
  "template_id": "$TEMPLATE",
  "name": "$NAME",
  "variables": {"project": "fastapi-celery-demo"},
  "target_overrides": {},
  "dry_run": true,
  "executor": "$EXECUTOR",
  "permission_mode": "$PERMISSION_MODE",
  "confirm_danger": false
}
JSON
echo
