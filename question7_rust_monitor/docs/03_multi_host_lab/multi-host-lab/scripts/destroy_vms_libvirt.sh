#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

ensure_lab_dirs
require_cmd virsh

if [[ "${CONFIRM_DESTROY:-}" != "YES" ]]; then
  echo "Refusing to destroy VMs without CONFIRM_DESTROY=YES."
  echo "This script supports all 15 lab VMs but is intentionally guarded."
  exit 1
fi

for vm in "${VM_NAMES[@]}"; do
  if ! virsh dominfo "${vm}" >/dev/null 2>&1; then
    echo "skip: VM does not exist ${vm}"
    continue
  fi

  if [[ "$(virsh domstate "${vm}" | tr -d '\r')" == "running" ]]; then
    virsh destroy "${vm}"
    echo "destroyed_running_domain: ${vm}"
  fi

  virsh undefine "${vm}" --snapshots-metadata --remove-all-storage || virsh undefine "${vm}" --snapshots-metadata
  echo "undefined: ${vm}"
done

virsh list --all
