#!/usr/bin/env bash
set -euo pipefail

CONTROLLER="http://192.168.150.10:8080"
OUT="evidence/final_validation"
RUN_LOCAL_CHECKS=true

while [[ $# -gt 0 ]]; do
  case "$1" in
    --controller) CONTROLLER="$2"; shift 2 ;;
    --out) OUT="$2"; shift 2 ;;
    --skip-local-checks) RUN_LOCAL_CHECKS=false; shift ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

mkdir -p "$OUT"

run_and_log() {
  local name="$1"
  shift
  echo "==== $name ====" | tee -a "$OUT/final_validation.log"
  set +e
  "$@" > "$OUT/${name}.out" 2>&1
  local rc=$?
  set -e
  cat "$OUT/${name}.out" >> "$OUT/final_validation.log"
  echo "rc=$rc" | tee -a "$OUT/final_validation.log"
  return "$rc"
}

if [[ "$RUN_LOCAL_CHECKS" == "true" ]]; then
  run_and_log cargo_fmt_check cargo fmt --check
  run_and_log cargo_build cargo build
  run_and_log cargo_test cargo test
fi

curl -sS "${CONTROLLER%/}/health" > "$OUT/health.json"
curl -sS "${CONTROLLER%/}/api/controller/status" > "$OUT/controller_status.json"
curl -sS "${CONTROLLER%/}/api/fleet/summary" > "$OUT/fleet_summary.json"
curl -sS "${CONTROLLER%/}/api/hosts" > "$OUT/hosts.json"
curl -sS "${CONTROLLER%/}/api/events?limit=50" > "$OUT/events.json"
curl -sS "${CONTROLLER%/}/api/incidents" > "$OUT/incidents.json"
curl -sS "${CONTROLLER%/}/dashboard" > "$OUT/dashboard.html"

cat > "$OUT/task_process_restart.json" <<'JSON'
{
  "host_id": "vm-app-2",
  "executor": "Ssh",
  "task_type": "DeploySystemdService",
  "title": "final dry-run restart demo worker",
  "description": "Final validation dry-run for process_watch_down.",
  "command": "systemctl",
  "args": ["restart", "rust-sysmonitor-demo-worker.service"],
  "service_name": "rust-sysmonitor-demo-worker.service",
  "working_dir": "/opt/sysmonitor-deploy/demo",
  "dry_run": true,
  "confirm_danger": false,
  "permission_mode": "safe",
  "created_by": "run_final_validation.sh"
}
JSON

cat > "$OUT/task_custom_recover.json" <<'JSON'
{
  "host_id": "vm-ops-1",
  "executor": "Ssh",
  "task_type": "SshCommand",
  "title": "final dry-run recover custom fail",
  "description": "Final validation dry-run for custom_monitor_failed.",
  "command": "rm",
  "args": ["-f", "/tmp/sysmonitor-custom-fail"],
  "file_path": "/tmp/sysmonitor-custom-fail",
  "dry_run": true,
  "confirm_danger": false,
  "permission_mode": "safe",
  "created_by": "run_final_validation.sh"
}
JSON

cat > "$OUT/task_disk_cleanup.json" <<'JSON'
{
  "host_id": "vm-db-1",
  "executor": "Ssh",
  "task_type": "SshCommand",
  "title": "final dry-run cleanup test fill file",
  "description": "Final validation dry-run for disk_usage_high.",
  "command": "rm",
  "args": ["-f", "/mnt/sysmonitor-disk-test/fill.bin"],
  "file_path": "/mnt/sysmonitor-disk-test/fill.bin",
  "dry_run": true,
  "confirm_danger": false,
  "permission_mode": "safe",
  "created_by": "run_final_validation.sh"
}
JSON

cat > "$OUT/task_danger_reject.json" <<'JSON'
{
  "host_id": "vm-ops-1",
  "executor": "Ssh",
  "task_type": "SshCommand",
  "title": "final rejected danger command",
  "command": "rm",
  "args": ["-rf", "/"],
  "dry_run": false,
  "confirm_danger": false,
  "permission_mode": "safe",
  "created_by": "run_final_validation.sh"
}
JSON

for task in process_restart custom_recover disk_cleanup danger_reject; do
  curl -sS -X POST "${CONTROLLER%/}/api/tasks" \
    -H 'Content-Type: application/json' \
    -d @"$OUT/task_${task}.json" > "$OUT/task_${task}_response.json"
done

curl -sS "${CONTROLLER%/}/api/tasks" > "$OUT/tasks.json"
curl -sS "${CONTROLLER%/}/api/audit" > "$OUT/audit.json"

{
  echo "controller=$CONTROLLER"
  echo -n "health="; cat "$OUT/health.json"; echo
  echo -n "status="; cat "$OUT/controller_status.json"; echo
  echo -n "fleet="; jq -c '{total_hosts, online_hosts, offline_hosts, latest_event_count}' "$OUT/fleet_summary.json"; echo
  echo -n "tasks="; jq -c '{count:(.tasks|length)}' "$OUT/tasks.json"; echo
  echo -n "audit="; jq -c '{count:(.audit|length), rejected:([.audit[] | select(.allowed==false)]|length)}' "$OUT/audit.json"; echo
} | tee "$OUT/final_validation_summary.txt"
