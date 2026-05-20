#!/usr/bin/env bash
set -euo pipefail

CONTROLLER="http://127.0.0.1:8080"
OUT="evidence/stage6_remote_task_ssh_deployment"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --controller) CONTROLLER="$2"; shift 2 ;;
    --out) OUT="$2"; shift 2 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

mkdir -p "$OUT"
curl -sS "${CONTROLLER%/}/api/deployment-templates" > "$OUT/deployment_templates.json"
curl -sS "${CONTROLLER%/}/api/tasks" > "$OUT/tasks.json"
curl -sS "${CONTROLLER%/}/api/deployments" > "$OUT/deployments.json"
curl -sS "${CONTROLLER%/}/api/audit" > "$OUT/audit.json"
curl -sS "${CONTROLLER%/}/api/fleet/summary" > "$OUT/fleet_summary.json"
curl -sS "${CONTROLLER%/}/api/hosts" > "$OUT/hosts.json"
curl -sS "${CONTROLLER%/}/" > "$OUT/dashboard_index.html"

echo "evidence_dir=$OUT"
