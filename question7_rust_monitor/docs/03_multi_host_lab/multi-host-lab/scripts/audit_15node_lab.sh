#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

ensure_lab_dirs
LOG_FILE="${LOG_DIR}/audit_15node_lab.log"
exec > >(tee "${LOG_FILE}") 2>&1

count_matches() {
  local pattern="$1"
  local file="$2"
  if [[ -f "${file}" ]]; then
    grep -Ec "${pattern}" "${file}" || true
  else
    echo 0
  fi
}

command_status() {
  local cmd="$1"
  if command -v "${cmd}" >/dev/null 2>&1; then
    echo "ok: ${cmd}=$(command -v "${cmd}")"
  else
    echo "missing: ${cmd}"
  fi
}

echo "== 15-node lab audit =="
echo "lab_dir=${LAB_DIR}"
echo "expected_vms=${#VM_NAMES[@]}"
echo "expected_total_vcpus=${TOTAL_VCPUS}"
echo "expected_total_memory_mb=${TOTAL_MEMORY_MB}"
echo "expected_total_disk_gb=${TOTAL_DISK_GB}"
echo "host_machine=${HOST_MACHINE}"
echo "cloud_image_arch=${CLOUD_IMAGE_ARCH}"
echo

echo "== static inventory =="
echo "vm_plan_vms=$(count_matches '^\[\[vms\]\]' "${LAB_DIR}/inventory/vm_plan.toml")"
echo "hosts_toml_hosts=$(count_matches '^\[\[hosts\]\]' "${LAB_DIR}/inventory/hosts.toml")"
echo "ssh_config_hosts=$(count_matches '^Host ' "${LAB_DIR}/inventory/ssh_config")"
network_xml_tmp="$(mktemp)"
generate_network_xml "${network_xml_tmp}"
echo "generated_network_dhcp_hosts=$(grep -c '<host mac=' "${network_xml_tmp}")"
rm -f "${network_xml_tmp}"
if "${SCRIPT_DIR}/validate_static_15node_plan.sh" >/dev/null 2>&1; then
  echo "static_plan_validation=ok"
else
  echo "static_plan_validation=failed"
fi
echo

echo "== local prerequisites =="
for cmd in virsh virt-install qemu-img cloud-localds genisoimage mkisofs ssh ssh-keygen ping; do
  command_status "${cmd}"
done
if sudo -n true >/dev/null 2>&1; then
  echo "ok: passwordless_sudo=true"
else
  echo "warn: passwordless_sudo=false"
fi
echo

echo "== local artifacts =="
[[ -f "${SSH_KEY}" ]] && echo "ok: ssh_private_key=${SSH_KEY}" || echo "missing: ssh_private_key=${SSH_KEY}"
[[ -f "${SSH_PUB_KEY}" ]] && echo "ok: ssh_public_key=${SSH_PUB_KEY}" || echo "missing: ssh_public_key=${SSH_PUB_KEY}"
[[ -s "${BASE_IMAGE}" ]] && echo "ok: base_image=${BASE_IMAGE}" || echo "missing: base_image=${BASE_IMAGE}"
echo "cloud_init_user_data=$(find "${CLOUD_INIT_DIR}" -mindepth 2 -maxdepth 2 -name user-data | wc -l)"
echo "cloud_init_meta_data=$(find "${CLOUD_INIT_DIR}" -mindepth 2 -maxdepth 2 -name meta-data | wc -l)"
echo "cloud_init_network_config=$(find "${CLOUD_INIT_DIR}" -mindepth 2 -maxdepth 2 -name network-config | wc -l)"
echo "cloud_init_seed_iso=$(find "${SEED_DIR}" -maxdepth 1 -name '*-seed.iso' | wc -l)"
echo "qcow2_disks=$(find "${DISK_DIR}" -maxdepth 1 -name '*.qcow2' | wc -l)"
echo

echo "== source guardrails =="
rust_repo="${PROJECT_ROOT}/rust-sysmonitor-ai"
c_repo="${PROJECT_ROOT}/sysmonitor"
echo "note=read-only dirty-state check; existing changes may predate multi-host-lab work"
if git -C "${rust_repo}" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  rust_src_changes="$(git -C "${rust_repo}" status --porcelain -- src | wc -l)"
  echo "rust_sysmonitor_ai_src_current_dirty_count=${rust_src_changes}"
  git -C "${rust_repo}" status --short -- src || true
else
  echo "rust_sysmonitor_ai_git_status=not_a_git_repo"
fi
if git -C "${c_repo}" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  c_src_changes="$(git -C "${c_repo}" status --porcelain | wc -l)"
  echo "sysmonitor_current_dirty_count=${c_src_changes}"
  git -C "${c_repo}" status --short || true
else
  echo "sysmonitor_git_status=not_a_git_repo"
fi
echo "lab_changes_scope=${LAB_DIR}"
echo

echo "== libvirt state =="
if command -v virsh >/dev/null 2>&1; then
  virsh net-info "${NETWORK_NAME}" || true
  echo
  virsh list --all || true
  echo
  for vm in "${VM_NAMES[@]}"; do
    if virsh dominfo "${vm}" >/dev/null 2>&1; then
      state="$(virsh domstate "${vm}" | tr -d '\r')"
      snapshots="$(virsh snapshot-list "${vm}" --name 2>/dev/null | grep -c '^base-ready$' || true)"
      echo "vm=${vm} state=${state} base_ready_snapshots=${snapshots}"
    else
      echo "vm=${vm} missing"
    fi
  done
else
  echo "blocked: virsh missing, cannot inspect network, VM, SSH, or snapshot state"
fi

echo
echo "audit_log=${LOG_FILE}"
