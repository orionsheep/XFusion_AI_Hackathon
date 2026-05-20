#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

ensure_lab_dirs
require_cmd virsh

timeout="${SHUTDOWN_TIMEOUT_SECONDS:-180}"

for vm in "${VM_NAMES[@]}"; do
  if ! virsh dominfo "${vm}" >/dev/null 2>&1; then
    echo "missing VM: ${vm}"
    continue
  fi

  state="$(virsh domstate "${vm}" | tr -d '\r')"
  if [[ "${state}" != "running" ]]; then
    echo "skip: not running ${vm} state=${state}"
  else
    virsh shutdown "${vm}"
    echo "shutdown_requested: ${vm}"
  fi
done

deadline=$((SECONDS + timeout))
while (( SECONDS < deadline )); do
  running=0
  for vm in "${VM_NAMES[@]}"; do
    if virsh dominfo "${vm}" >/dev/null 2>&1 && [[ "$(virsh domstate "${vm}" | tr -d '\r')" == "running" ]]; then
      running=$((running + 1))
    fi
  done
  if (( running == 0 )); then
    break
  fi
  echo "waiting for ${running} VM(s) to shut down"
  sleep 5
done

if [[ "${FORCE_DESTROY_AFTER_TIMEOUT:-0}" == "1" ]]; then
  for vm in "${VM_NAMES[@]}"; do
    if virsh dominfo "${vm}" >/dev/null 2>&1 && [[ "$(virsh domstate "${vm}" | tr -d '\r')" == "running" ]]; then
      virsh destroy "${vm}"
      echo "forced_off: ${vm}"
    fi
  done
fi

virsh list --all
