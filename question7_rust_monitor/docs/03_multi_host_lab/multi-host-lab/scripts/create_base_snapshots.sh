#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

ensure_lab_dirs
require_cmd virsh

snapshot_name="base-ready"
failures=0
mkdir -p "${SNAPSHOT_DIR}"

for vm in "${VM_NAMES[@]}"; do
  if ! virsh dominfo "${vm}" >/dev/null 2>&1; then
    echo "missing VM: ${vm}"
    failures=$((failures + 1))
    continue
  fi

  if virsh snapshot-list "${vm}" --name | grep -Fxq "${snapshot_name}"; then
    echo "skip: snapshot ${snapshot_name} already exists for ${vm}"
  else
    echo "creating snapshot ${snapshot_name} for ${vm}"
    overlay="${SNAPSHOT_DIR}/${vm}-${snapshot_name}.qcow2"
    if [[ -e "${overlay}" ]]; then
      echo "snapshot_overlay_exists_without_metadata: ${overlay}"
      failures=$((failures + 1))
      continue
    fi
    if virsh snapshot-create-as "${vm}" "${snapshot_name}" "Base ready state after SSH/network/tools/roles for 15-node rust-sysmonitor-ai lab" \
      --disk-only --atomic \
      --diskspec "vda,file=${overlay},snapshot=external" \
      --diskspec "sda,snapshot=no"; then
      echo "snapshot_created: ${vm}"
    else
      echo "snapshot_failed: ${vm}"
      failures=$((failures + 1))
    fi
  fi

  echo "--- snapshot-list ${vm} ---"
  virsh snapshot-list "${vm}" || true
done

if (( failures > 0 )); then
  echo "snapshot_failures=${failures}"
  exit 1
fi

echo "base_snapshots_ok=true"
