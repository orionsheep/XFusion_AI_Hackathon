#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

ensure_lab_dirs

if [[ ! -f "${SSH_PUB_KEY}" ]]; then
  echo "missing SSH public key: ${SSH_PUB_KEY}" >&2
  echo "run multi-host-lab/scripts/create_lab_ssh_key.sh first" >&2
  exit 1
fi

pub_key="$(<"${SSH_PUB_KEY}")"

SEED_TOOL=""
if command -v cloud-localds >/dev/null 2>&1; then
  SEED_TOOL="cloud-localds"
elif command -v genisoimage >/dev/null 2>&1; then
  SEED_TOOL="genisoimage"
elif command -v mkisofs >/dev/null 2>&1; then
  SEED_TOOL="mkisofs"
fi

make_seed_iso() {
  local vm="$1"
  local vm_dir="${CLOUD_INIT_DIR}/${vm}"
  local seed
  seed="$(vm_seed_path "${vm}")"

  if [[ "${SEED_TOOL}" == "cloud-localds" ]]; then
    cloud-localds --network-config="${vm_dir}/network-config" "${seed}" "${vm_dir}/user-data" "${vm_dir}/meta-data"
  elif [[ "${SEED_TOOL}" == "genisoimage" ]]; then
    genisoimage -quiet -output "${seed}" -volid cidata -joliet -rock \
      "${vm_dir}/user-data" "${vm_dir}/meta-data" "${vm_dir}/network-config"
  elif [[ "${SEED_TOOL}" == "mkisofs" ]]; then
    mkisofs -quiet -output "${seed}" -volid cidata -joliet -rock \
      "${vm_dir}/user-data" "${vm_dir}/meta-data" "${vm_dir}/network-config"
  else
    echo "missing cloud-localds, genisoimage, or mkisofs" >&2
    return 1
  fi
}

seed_failures=0
for vm in "${VM_NAMES[@]}"; do
  vm_dir="${CLOUD_INIT_DIR}/${vm}"
  mkdir -p "${vm_dir}"

  cat >"${vm_dir}/user-data" <<EOF
#cloud-config
preserve_hostname: false
hostname: ${vm}
fqdn: ${vm}.sysmonitor.local
manage_etc_hosts: true
ssh_pwauth: false
disable_root: true
users:
  - name: ${SSH_USER}
    gecos: rust sysmonitor lab user
    groups: [adm, sudo]
    sudo: ALL=(ALL) NOPASSWD:ALL
    shell: /bin/bash
    lock_passwd: true
    ssh_authorized_keys:
      - ${pub_key}
package_update: false
package_upgrade: false
runcmd:
  - [bash, -lc, "systemctl enable --now ssh || systemctl enable --now sshd || true"]
  - [bash, -lc, "systemctl enable --now qemu-guest-agent || true"]
EOF

  cat >"${vm_dir}/meta-data" <<EOF
instance-id: iid-${vm}
local-hostname: ${vm}
EOF

  cat >"${vm_dir}/network-config" <<EOF
version: 2
ethernets:
  nic0:
    match:
      macaddress: "${VM_MAC[$vm]}"
    set-name: eth0
    dhcp4: true
    dhcp6: false
EOF

  echo "created cloud-init source files for ${vm}: user-data meta-data network-config"
  if [[ -z "${SEED_TOOL}" ]]; then
    echo "seed_pending: ${vm} missing cloud-localds, genisoimage, or mkisofs"
    seed_failures=$((seed_failures + 1))
    continue
  fi

  rm -f "$(vm_seed_path "${vm}")"
  if make_seed_iso "${vm}"; then
    echo "created: $(vm_seed_path "${vm}")"
  else
    echo "seed_failed: ${vm}"
    seed_failures=$((seed_failures + 1))
  fi
done

if (( seed_failures > 0 )); then
  echo "seed_iso_failures=${seed_failures}"
  echo "Install cloud-image-utils or genisoimage, then rerun this script to create seed.iso files."
  exit 1
fi

echo "cloud_init_ok=true"
