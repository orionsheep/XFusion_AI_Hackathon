#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

ensure_lab_dirs

if [[ ! -f "${SSH_KEY}" ]]; then
  echo "missing SSH key: ${SSH_KEY}" >&2
  exit 1
fi

deadline=$((SECONDS + 900))
interval=10

declare -A READY=()
for vm in "${VM_NAMES[@]}"; do
  READY["${vm}"]=0
done

while (( SECONDS < deadline )); do
  pending=0
  for vm in "${VM_NAMES[@]}"; do
    if [[ "${READY[$vm]}" == "1" ]]; then
      continue
    fi

    if run_vm_ssh "${vm}" "hostname" >/dev/null 2>&1; then
      READY["${vm}"]=1
      echo "ready: ${vm} ${VM_IP[$vm]}"
    else
      pending=$((pending + 1))
      echo "waiting: ${vm} ${VM_IP[$vm]}"
    fi
  done

  if (( pending == 0 )); then
    echo "all_ssh_ready=true"
    exit 0
  fi

  sleep "${interval}"
done

echo "SSH wait timed out after 15 minutes. Pending VMs:"
for vm in "${VM_NAMES[@]}"; do
  if [[ "${READY[$vm]}" != "1" ]]; then
    echo "pending: ${vm} ${VM_IP[$vm]}"
  fi
done
exit 1
