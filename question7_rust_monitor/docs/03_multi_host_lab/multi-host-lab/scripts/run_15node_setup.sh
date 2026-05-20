#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

ensure_lab_dirs
LOG_FILE="${LOG_DIR}/run_15node_setup.log"
exec > >(tee "${LOG_FILE}") 2>&1

run_step() {
  local step_name="$1"
  local command_path="$2"
  echo
  echo "== ${step_name} =="
  echo "command=${command_path}"
  if "${command_path}"; then
    echo "step_ok=${step_name}"
  else
    local rc=$?
    echo "step_failed=${step_name}"
    echo "exit_code=${rc}"
    echo "failed_command=${command_path}"
    echo "setup_log=${LOG_FILE}"
    exit "${rc}"
  fi
}

echo "== rust-sysmonitor-ai 15-node setup runner =="
echo "project_root=${PROJECT_ROOT}"
echo "lab_dir=${LAB_DIR}"
echo "fleet_size=${#VM_NAMES[@]}"
echo "total_vcpus=${TOTAL_VCPUS}"
echo "total_memory_mb=${TOTAL_MEMORY_MB}"
echo "total_disk_gb=${TOTAL_DISK_GB}"

run_step "check_host_for_vm" "${SCRIPT_DIR}/check_host_for_vm.sh"
run_step "create_lab_ssh_key" "${SCRIPT_DIR}/create_lab_ssh_key.sh"
run_step "create_sysmonitor_network" "${SCRIPT_DIR}/create_sysmonitor_network.sh"
run_step "prepare_cloud_image" "${SCRIPT_DIR}/prepare_cloud_image.sh"
run_step "generate_cloud_init" "${SCRIPT_DIR}/generate_cloud_init.sh"
run_step "create_vm_disks" "${SCRIPT_DIR}/create_vm_disks.sh"
run_step "create_vms_libvirt" "${SCRIPT_DIR}/create_vms_libvirt.sh"
run_step "wait_for_vms_ssh" "${SCRIPT_DIR}/wait_for_vms_ssh.sh"
run_step "verify_vm_network" "${SCRIPT_DIR}/verify_vm_network.sh"
run_step "install_tools_to_vms" "${SCRIPT_DIR}/install_tools_to_vms.sh"
run_step "mark_vm_roles" "${SCRIPT_DIR}/mark_vm_roles.sh"
run_step "create_base_snapshots" "${SCRIPT_DIR}/create_base_snapshots.sh"
run_step "collect_vm_evidence" "${SCRIPT_DIR}/collect_vm_evidence.sh"

echo
echo "setup_ok=true"
echo "setup_log=${LOG_FILE}"
