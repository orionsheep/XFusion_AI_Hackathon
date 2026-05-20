#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

ensure_lab_dirs
LOG_FILE="${LOG_DIR}/install_tools_to_vms.log"
exec > >(tee "${LOG_FILE}") 2>&1

packages=(
  ca-certificates
  curl
  wget
  vim
  nano
  htop
  sysstat
  lsof
  psmisc
  iproute2
  iputils-ping
  net-tools
  jq
  qemu-guest-agent
)

failures=0
for vm in "${VM_NAMES[@]}"; do
  echo "== install base tools on ${vm} ${VM_IP[$vm]} =="
  package_line="${packages[*]}"
  remote_script="$(mktemp)"
  cat >"${remote_script}" <<EOF
set -e
sudo DEBIAN_FRONTEND=noninteractive apt-get update
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y ${package_line}
sudo systemctl enable --now qemu-guest-agent || true
EOF
  if ssh $(ssh_opts) "${SSH_USER}@${VM_IP[$vm]}" "bash -s" <"${remote_script}"; then
    echo "install_ok: ${vm}"
  else
    echo "install_fail: ${vm}"
    failures=$((failures + 1))
  fi
  rm -f "${remote_script}"
done

echo "install_log=${LOG_FILE}"
if (( failures > 0 )); then
  echo "install_failures=${failures}"
  exit 1
fi

echo "install_tools_ok=true"
