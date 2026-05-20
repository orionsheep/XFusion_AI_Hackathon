#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

ensure_lab_dirs
require_cmd virsh

snapshot_name="base-ready"
failures=0

for vm in "${VM_NAMES[@]}"; do
  if ! virsh dominfo "${vm}" >/dev/null 2>&1; then
    echo "missing VM: ${vm}"
    failures=$((failures + 1))
    continue
  fi

  if ! virsh snapshot-list "${vm}" --name | grep -Fxq "${snapshot_name}"; then
    echo "missing snapshot ${snapshot_name} for ${vm}"
    failures=$((failures + 1))
    continue
  fi

  echo "reverting ${vm} to ${snapshot_name}"
  if virsh snapshot-revert "${vm}" "${snapshot_name}" --running; then
    echo "revert_ok: ${vm}"
  elif virsh snapshot-revert "${vm}" "${snapshot_name}"; then
    echo "revert_ok: ${vm}"
  else
    echo "revert_failed: ${vm}"
    echo "This lab uses external disk-only snapshots on pflash/UEFI guests."
    echo "Manual recovery may require shutting down the VM, discarding ${SNAPSHOT_DIR}/${vm}-${snapshot_name}.qcow2, and repointing vda to $(vm_disk_path "${vm}")."
    failures=$((failures + 1))
  fi
done

if (( failures > 0 )); then
  echo "revert_failures=${failures}"
  exit 1
fi

echo "revert_base_snapshots_ok=true"
