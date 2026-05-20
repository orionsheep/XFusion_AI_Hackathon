#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

ensure_lab_dirs
require_cmd virsh

echo "== libvirt network =="
virsh net-info "${NETWORK_NAME}" || true
echo

echo "== virsh list --all =="
virsh list --all
echo

for vm in "${VM_NAMES[@]}"; do
  echo "== ${vm} =="
  if virsh dominfo "${vm}" >/dev/null 2>&1; then
    virsh dominfo "${vm}"
    echo "-- domifaddr --"
    virsh domifaddr "${vm}" || true
    echo "-- snapshots --"
    virsh snapshot-list "${vm}" || true
  else
    echo "missing VM"
  fi
  echo
done
