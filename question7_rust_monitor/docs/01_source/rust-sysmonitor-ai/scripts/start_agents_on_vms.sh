#!/usr/bin/env bash
set -euo pipefail

LAB_DIR="/home/xfusion/rust-sysmonitor-work/multi-host-lab"
INVENTORY="${INVENTORY:-$LAB_DIR/inventory/hosts.toml}"
KEY="${KEY:-$LAB_DIR/keys/sysmon_vm_ed25519}"
SSH_USER="${SSH_USER:-xfusion}"
EXECUTE=false

if [[ "${1:-}" == "--execute" ]]; then
  EXECUTE=true
fi

if [[ ! -f "$INVENTORY" ]]; then
  echo "inventory not found: $INVENTORY"
  exit 0
fi

awk -F'"' '
  function flush() {
    if (name != "" && ip != "" && role != "controller" && role != "control-plane" && name !~ /controller/) {
      print name "|" ip;
    }
    name=""; role=""; ip="";
  }
  /^[[:space:]]*\[\[/ { flush(); next }
  /^[[:space:]]*(name|host_id)[[:space:]]*=/ { name=$2; next }
  /^[[:space:]]*role[[:space:]]*=/ { role=$2; next }
  /^[[:space:]]*(ip|address)[[:space:]]*=/ { ip=$2; next }
  END { flush() }
' "$INVENTORY" | while IFS='|' read -r name ip; do
  cmd='cd /home/xfusion && nohup ./rust-sysmonitor agent run --config ./agent.toml > /tmp/rust-sysmonitor-agent.out 2>&1 &'
  if "$EXECUTE"; then
    ssh -i "$KEY" -o StrictHostKeyChecking=no "$SSH_USER@$ip" "$cmd"
  else
    echo "[dry-run] $name: ssh -i $KEY $SSH_USER@$ip '$cmd'"
  fi
done
