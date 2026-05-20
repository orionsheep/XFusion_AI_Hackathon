#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LAB_DIR="/home/xfusion/rust-sysmonitor-work/multi-host-lab"
INVENTORY="${INVENTORY:-$LAB_DIR/inventory/hosts.toml}"
KEY="${KEY:-$LAB_DIR/keys/sysmon_vm_ed25519}"
SSH_USER="${SSH_USER:-xfusion}"
CONTROLLER_URL="${CONTROLLER_URL:-http://192.168.150.10:8080}"
EXECUTE=false

if [[ "${1:-}" == "--execute" ]]; then
  EXECUTE=true
fi

run_cmd() {
  if "$EXECUTE"; then
    "$@"
  else
    printf '[dry-run] '
    printf '%q ' "$@"
    printf '\n'
  fi
}

parse_hosts() {
  awk -F'"' '
    function flush() {
      if (name != "" && ip != "") {
        if (role == "") role = "agent";
        print name "|" role "|" ip;
      }
      name=""; role=""; ip="";
    }
    /^[[:space:]]*\[\[/ { flush(); next }
    /^[[:space:]]*(name|host_id)[[:space:]]*=/ { name=$2; next }
    /^[[:space:]]*role[[:space:]]*=/ { role=$2; next }
    /^[[:space:]]*(ip|address)[[:space:]]*=/ { ip=$2; next }
    END { flush() }
  ' "$INVENTORY"
}

if [[ ! -f "$INVENTORY" ]]; then
  echo "inventory not found: $INVENTORY"
  exit 0
fi

cd "$ROOT_DIR"
run_cmd cargo build --release

while IFS='|' read -r name role ip; do
  [[ -n "$name" && -n "$ip" ]] || continue
  tmp_config="$(mktemp)"
  cat >"$tmp_config" <<EOF_AGENT
[agent]
host_id = "$name"
role = "$role"
controller_url = "$CONTROLLER_URL"
agent_port = 9100
heartbeat_secs = 5
upload_events = true
upload_ai_reports = true
offline_queue_limit = 1000

[runtime]
pid_file = "/tmp/rust-sysmonitor-agent.pid"
log_file = "/tmp/rust-sysmonitor-agent.log"
tick_secs = 5

[collectors]
enabled = true

[security]
allow_remote_execute = false
dry_run_only = true
EOF_AGENT

  run_cmd scp -i "$KEY" -o StrictHostKeyChecking=no "$ROOT_DIR/target/release/rust-sysmonitor" "$SSH_USER@$ip:/home/xfusion/rust-sysmonitor"
  run_cmd scp -i "$KEY" -o StrictHostKeyChecking=no "$tmp_config" "$SSH_USER@$ip:/home/xfusion/agent.toml"
  rm -f "$tmp_config"
done < <(parse_hosts)
