#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

ensure_lab_dirs
LOG_FILE="${LOG_DIR}/check_host_for_vm.log"
exec > >(tee "${LOG_FILE}") 2>&1

echo "== rust-sysmonitor-ai 15-node VM host preflight =="
echo "project_root=${PROJECT_ROOT}"
echo "lab_dir=${LAB_DIR}"
echo "network=${NETWORK_NAME} bridge=${NETWORK_BRIDGE} cidr=${NETWORK_CIDR}"
echo "host_machine=${HOST_MACHINE} cloud_image_arch=${CLOUD_IMAGE_ARCH}"
echo "planned_vms=${#VM_NAMES[@]} total_vcpus=${TOTAL_VCPUS} total_memory_mb=${TOTAL_MEMORY_MB} total_disk_gb=${TOTAL_DISK_GB}"

failures=0

check_cmd() {
  local cmd="$1"
  if command -v "${cmd}" >/dev/null 2>&1; then
    echo "ok: ${cmd} -> $(command -v "${cmd}")"
  else
    echo "FAIL: missing command ${cmd}"
    failures=$((failures + 1))
  fi
}

for cmd in virsh virt-install qemu-img ssh ssh-keygen ping; do
  check_cmd "${cmd}"
done

if command -v cloud-localds >/dev/null 2>&1; then
  echo "ok: cloud-localds -> $(command -v cloud-localds)"
elif command -v genisoimage >/dev/null 2>&1; then
  echo "ok: genisoimage -> $(command -v genisoimage)"
elif command -v mkisofs >/dev/null 2>&1; then
  echo "ok: mkisofs -> $(command -v mkisofs)"
else
  echo "FAIL: missing cloud-init seed ISO tool: install cloud-image-utils or genisoimage"
  failures=$((failures + 1))
fi

mem_total_mb="$(awk '/MemTotal:/ {print int($2 / 1024)}' /proc/meminfo)"
mem_reserved_mb=$((mem_total_mb - TOTAL_MEMORY_MB))
echo "host_memory_mb=${mem_total_mb} planned_vm_memory_mb=${TOTAL_MEMORY_MB} remaining_after_plan_mb=${mem_reserved_mb}"
if (( mem_reserved_mb < HOST_RESERVED_MEMORY_MB )); then
  echo "FAIL: planned VM memory leaves less than ${HOST_RESERVED_MEMORY_MB} MB for host"
  failures=$((failures + 1))
else
  echo "ok: host memory reserve >= ${HOST_RESERVED_MEMORY_MB} MB"
fi

available_disk_gb="$(df -BG "${LAB_DIR}" | awk 'NR==2 {gsub(/G/, "", $4); print $4}')"
echo "lab_filesystem_available_gb=${available_disk_gb} planned_virtual_disk_gb=${TOTAL_DISK_GB}"
if (( available_disk_gb < 100 )); then
  echo "FAIL: less than 100 GB available on lab filesystem"
  failures=$((failures + 1))
else
  echo "ok: lab filesystem has enough free space for qcow2-backed lab disks"
fi

if [[ -e /dev/kvm ]]; then
  echo "ok: /dev/kvm exists"
else
  echo "FAIL: /dev/kvm is missing"
  failures=$((failures + 1))
fi

if sudo -n true >/dev/null 2>&1; then
  echo "ok: passwordless sudo is available"
else
  echo "WARN: passwordless sudo is not available; libvirt setup may require an interactive sudo session or libvirt group access"
fi

if command -v virsh >/dev/null 2>&1; then
  if virsh net-info "${NETWORK_NAME}" >/dev/null 2>&1; then
    echo "ok: libvirt network ${NETWORK_NAME} exists"
    virsh net-info "${NETWORK_NAME}" || true
  else
    echo "info: libvirt network ${NETWORK_NAME} does not exist yet"
  fi
fi

if (( failures > 0 )); then
  echo "preflight_failed=${failures}"
  echo "Install missing virtualization packages before running VM creation."
  echo
  echo "Ubuntu 24.04 repair commands for an interactive sudo shell:"
  echo "  sudo apt-get update"
  echo "  sudo apt-get install -y qemu-kvm libvirt-daemon-system libvirt-clients virtinst qemu-utils cloud-image-utils genisoimage"
  echo "  sudo systemctl enable --now libvirtd"
  echo "  sudo usermod -aG libvirt,kvm ${USER}"
  echo "Then log out and log back in, or start a new shell with refreshed groups."
  echo "Or run: multi-host-lab/scripts/install_host_vm_dependencies_ubuntu.sh"
  exit 1
fi

echo "preflight_ok=true"
