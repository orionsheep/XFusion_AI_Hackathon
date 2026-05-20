#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

ensure_lab_dirs

timestamp="$(date +%Y%m%d-%H%M%S)"
run_dir="${EVIDENCE_DIR}/vm-environment-15nodes-evidence-${timestamp}"
archive="${run_dir}.tar.gz"
mkdir -p "${run_dir}/virsh" "${run_dir}/ssh" "${run_dir}/inventory" "${run_dir}/logs"

failures=0
virsh_available=0
if command -v virsh >/dev/null 2>&1; then
  virsh_available=1
else
  failures=$((failures + 1))
fi

{
  echo "generated_at=${timestamp}"
  echo "network=${NETWORK_NAME}"
  echo "bridge=${NETWORK_BRIDGE}"
  echo "cidr=${NETWORK_CIDR}"
  echo "gateway=${NETWORK_GATEWAY}"
  echo "fleet_size=${#VM_NAMES[@]}"
  echo "total_vcpus=${TOTAL_VCPUS}"
  echo "total_memory_mb=${TOTAL_MEMORY_MB}"
  echo "total_disk_gb=${TOTAL_DISK_GB}"
  echo "host_machine=${HOST_MACHINE}"
  echo "cloud_image_arch=${CLOUD_IMAGE_ARCH}"
  echo "libvirt_image_root=${LIBVIRT_IMAGE_ROOT}"
  echo "virsh_available=${virsh_available}"
} >"${run_dir}/summary.txt"

cp -a "${LAB_DIR}/inventory/." "${run_dir}/inventory/" 2>/dev/null || true
cp -a "${LOG_DIR}/." "${run_dir}/logs/" 2>/dev/null || true

if (( virsh_available == 1 )); then
  virsh list --all >"${run_dir}/virsh/list-all.txt" 2>&1 || true
  virsh net-info "${NETWORK_NAME}" >"${run_dir}/virsh/net-info.txt" 2>&1 || true
  virsh net-dumpxml "${NETWORK_NAME}" >"${run_dir}/virsh/net-dumpxml.xml" 2>&1 || true
else
  echo "virsh_missing=true" >"${run_dir}/virsh/virsh-missing.txt"
  echo "virsh_missing: cannot collect dominfo/domifaddr/network XML" >>"${run_dir}/summary.txt"
fi

for vm in "${VM_NAMES[@]}"; do
  {
    echo "host_id=${vm}"
    echo "role=${VM_ROLE[$vm]}"
    echo "ip=${VM_IP[$vm]}"
    echo "mac=${VM_MAC[$vm]}"
    echo "vcpus=${VM_VCPUS[$vm]}"
    echo "memory_mb=${VM_MEMORY_MB[$vm]}"
    echo "disk_gb=${VM_DISK_GB[$vm]}"
  } >"${run_dir}/${vm}.txt"

  if (( virsh_available == 1 )); then
    virsh dominfo "${vm}" >"${run_dir}/virsh/${vm}-dominfo.txt" 2>&1 || {
      echo "dominfo_failed: ${vm}" >>"${run_dir}/summary.txt"
      failures=$((failures + 1))
    }
    virsh domifaddr "${vm}" >"${run_dir}/virsh/${vm}-domifaddr.txt" 2>&1 || true
    virsh snapshot-list "${vm}" >"${run_dir}/virsh/${vm}-snapshot-list.txt" 2>&1 || true

    if run_vm_ssh "${vm}" "hostname; uname -a; free -h; df -h; ip addr" >"${run_dir}/ssh/${vm}.txt" 2>&1; then
      echo "ssh_evidence_ok: ${vm}"
    else
      echo "ssh_evidence_failed: ${vm}" | tee -a "${run_dir}/summary.txt"
      failures=$((failures + 1))
    fi
  else
    echo "skipped: virsh missing, VM not inspectable from this host" >"${run_dir}/virsh/${vm}-dominfo.txt"
    echo "skipped: virsh missing, VM not inspectable from this host" >"${run_dir}/virsh/${vm}-domifaddr.txt"
    echo "skipped: virsh missing, SSH evidence not attempted" >"${run_dir}/ssh/${vm}.txt"
  fi
done

tar -czf "${archive}" -C "${EVIDENCE_DIR}" "$(basename "${run_dir}")"
echo "${archive}" >"${EVIDENCE_DIR}/latest_vm_evidence_path.txt"
echo "evidence_archive=${archive}"

if (( failures > 0 )); then
  echo "evidence_failures=${failures}"
  exit 1
fi

echo "collect_evidence_ok=true"
