#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

ensure_lab_dirs
LOG_FILE="${LOG_DIR}/verify_vm_network.log"
exec > >(tee "${LOG_FILE}") 2>&1

failures=0

echo "== host ping to 15 VMs =="
for vm in "${VM_NAMES[@]}"; do
  if ping -c 1 -W 2 "${VM_IP[$vm]}"; then
    echo "ping_ok: ${vm} ${VM_IP[$vm]}"
  else
    echo "ping_fail: ${vm} ${VM_IP[$vm]}"
    failures=$((failures + 1))
  fi
done

echo "== host SSH checks on 15 VMs =="
for vm in "${VM_NAMES[@]}"; do
  echo "--- ${vm} ${VM_IP[$vm]} ---"
  if run_vm_ssh "${vm}" "hostname; uname -a; free -h; df -h; ip addr"; then
    echo "ssh_check_ok: ${vm}"
  else
    echo "ssh_check_fail: ${vm}"
    failures=$((failures + 1))
  fi
done

echo "== controller ping to other 14 VMs =="
for vm in "${VM_NAMES[@]}"; do
  if [[ "${vm}" == "controller" ]]; then
    continue
  fi
  if run_vm_ssh controller "ping -c 1 -W 2 ${VM_IP[$vm]}"; then
    echo "controller_ping_ok: ${vm} ${VM_IP[$vm]}"
  else
    echo "controller_ping_fail: ${vm} ${VM_IP[$vm]}"
    failures=$((failures + 1))
  fi
done

echo "verify_log=${LOG_FILE}"
if (( failures > 0 )); then
  echo "verify_failures=${failures}"
  exit 1
fi

echo "verify_ok=true"
