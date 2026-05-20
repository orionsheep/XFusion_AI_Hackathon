#!/usr/bin/env bash
set -euo pipefail

LAB_DIR="/home/xfusion/rust-sysmonitor-work/multi-host-lab"
INVENTORY="${INVENTORY:-$LAB_DIR/inventory/hosts.toml}"
KEY="${KEY:-$LAB_DIR/keys/sysmon_vm_ed25519}"
SSH_USER="${SSH_USER:-xfusion}"
CONTROLLER_IP="${CONTROLLER_IP:-192.168.150.10}"
EXECUTE=false

if [[ "${1:-}" == "--execute" ]]; then
  EXECUTE=true
fi

controller_from_inventory() {
  [[ -f "$INVENTORY" ]] || return 0
  awk -F'"' '
    function flush() {
      if ((role == "controller" || role == "control-plane" || name ~ /controller/) && ip != "") print ip;
      name=""; role=""; ip="";
    }
    /^[[:space:]]*\[\[/ { flush(); next }
    /^[[:space:]]*(name|host_id)[[:space:]]*=/ { name=$2; next }
    /^[[:space:]]*role[[:space:]]*=/ { role=$2; next }
    /^[[:space:]]*(ip|address)[[:space:]]*=/ { ip=$2; next }
    END { flush() }
  ' "$INVENTORY" | head -n 1
}

detected_ip="$(controller_from_inventory)"
if [[ -n "$detected_ip" ]]; then
  CONTROLLER_IP="$detected_ip"
fi

cmd='cd /home/xfusion && ./rust-sysmonitor controller run --config ./controller.toml'
if "$EXECUTE"; then
  ssh -i "$KEY" -o StrictHostKeyChecking=no "$SSH_USER@$CONTROLLER_IP" "$cmd"
else
  echo "[dry-run] ssh -i $KEY $SSH_USER@$CONTROLLER_IP '$cmd'"
fi
