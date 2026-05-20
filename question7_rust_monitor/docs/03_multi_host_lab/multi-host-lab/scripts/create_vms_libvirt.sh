#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

ensure_lab_dirs
require_cmd virsh
require_cmd virt-install

OS_VARIANT="${OS_VARIANT:-ubuntu24.04}"

if ! virsh net-info "${NETWORK_NAME}" >/dev/null 2>&1; then
  echo "missing libvirt network: ${NETWORK_NAME}" >&2
  echo "run multi-host-lab/scripts/create_sysmonitor_network.sh first" >&2
  exit 1
fi

for vm in "${VM_NAMES[@]}"; do
  if virsh dominfo "${vm}" >/dev/null 2>&1; then
    echo "skip: VM already exists: ${vm}"
    continue
  fi

  disk="$(vm_disk_path "${vm}")"
  seed="$(vm_seed_path "${vm}")"
  if [[ ! -s "${disk}" ]]; then
    echo "missing disk for ${vm}: ${disk}" >&2
    exit 1
  fi
  if [[ ! -s "${seed}" ]]; then
    echo "missing cloud-init seed for ${vm}: ${seed}" >&2
    exit 1
  fi

  echo "creating VM: ${vm} ip=${VM_IP[$vm]} mac=${VM_MAC[$vm]} vcpus=${VM_VCPUS[$vm]} memory_mb=${VM_MEMORY_MB[$vm]}"
  virt-install \
    --name "${vm}" \
    --memory "${VM_MEMORY_MB[$vm]}" \
    --vcpus "${VM_VCPUS[$vm]}" \
    --disk "path=${disk},format=qcow2,bus=virtio" \
    --disk "path=${seed},device=cdrom" \
    --network "network=${NETWORK_NAME},model=virtio,mac=${VM_MAC[$vm]}" \
    --os-variant "${OS_VARIANT}" \
    --virt-type kvm \
    --graphics none \
    --console pty,target_type=serial \
    --import \
    --noautoconsole \
    --boot hd
done

virsh list --all
