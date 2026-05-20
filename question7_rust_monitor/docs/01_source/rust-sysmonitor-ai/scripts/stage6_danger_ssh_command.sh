#!/usr/bin/env bash
set -euo pipefail

CONTROLLER="http://127.0.0.1:8080"
HOST=""
COMMAND=""
CONFIRM=false
DANGER=false

while [[ $# -gt 0 ]]; do
  case "$1" in
    --controller) CONTROLLER="$2"; shift 2 ;;
    --host) HOST="$2"; shift 2 ;;
    --command) COMMAND="$2"; shift 2 ;;
    --danger) DANGER=true; shift ;;
    --confirm-danger) CONFIRM=true; shift ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

if [[ "$DANGER" != "true" || "$CONFIRM" != "true" || -z "$HOST" || -z "$COMMAND" ]]; then
  cat >&2 <<'MSG'
Danger mode is test-lab only. This script defaults to no-op.
Required: --danger --confirm-danger --host HOST --command COMMAND
MSG
  exit 0
fi

curl -sS -X POST "${CONTROLLER%/}/api/tasks" \
  -H 'Content-Type: application/json' \
  -d @- <<JSON
{
  "host_id": "$HOST",
  "executor": "Ssh",
  "task_type": "SshCommand",
  "title": "danger ssh command",
  "command": "$COMMAND",
  "args": [],
  "dry_run": false,
  "confirm_danger": true,
  "permission_mode": "danger",
  "created_by": "stage6_danger_ssh_command.sh"
}
JSON
echo
