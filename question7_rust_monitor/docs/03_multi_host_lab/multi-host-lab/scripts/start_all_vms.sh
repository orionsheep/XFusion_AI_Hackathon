#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

ensure_lab_dirs
require_cmd virsh

for vm in "${VM_NAMES[@]}"; do
  if ! virsh dominfo "${vm}" >/dev/null 2>&1; then
    echo "missing VM: ${vm}"
    continue
  fi

  state="$(virsh domstate "${vm}" | tr -d '\r')"
  if [[ "${state}" == "running" ]]; then
    echo "skip: already running ${vm}"
  else
    virsh start "${vm}"
    echo "started: ${vm}"
  fi
done

virsh list --all
