#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

ensure_lab_dirs
require_cmd qemu-img

if [[ ! -s "${BASE_IMAGE}" ]]; then
  echo "missing base cloud image: ${BASE_IMAGE}" >&2
  echo "run multi-host-lab/scripts/prepare_cloud_image.sh first" >&2
  exit 1
fi

for vm in "${VM_NAMES[@]}"; do
  disk="$(vm_disk_path "${vm}")"
  if [[ -e "${disk}" ]]; then
    echo "skip: disk exists for ${vm}: ${disk}"
    continue
  fi

  qemu-img create -f qcow2 -F qcow2 -b "${BASE_IMAGE}" "${disk}" "${VM_DISK_GB[$vm]}G"
  echo "created: ${disk} size=${VM_DISK_GB[$vm]}G"
done
