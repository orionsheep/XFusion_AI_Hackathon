#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"
ensure_lab_dirs
LOG_FILE="${LOG_DIR}/install_host_vm_dependencies_ubuntu.log"
exec > >(tee "${LOG_FILE}") 2>&1

if [[ -r /etc/os-release ]]; then
  # shellcheck disable=SC1091
  source /etc/os-release
else
  echo "missing /etc/os-release; this installer expects Ubuntu 24.04 or compatible" >&2
  exit 1
fi

if [[ "${ID:-}" != "ubuntu" ]]; then
  echo "warning: detected ID=${ID:-unknown}; package names are intended for Ubuntu 24.04" >&2
fi

if ! command -v sudo >/dev/null 2>&1; then
  echo "missing sudo" >&2
  exit 1
fi

packages=(
  qemu-kvm
  libvirt-daemon-system
  libvirt-clients
  virtinst
  qemu-utils
  cloud-image-utils
  genisoimage
)

echo "This script installs host virtualization dependencies for the 15-node lab."
echo "It does not modify physical NICs and does not create or destroy VMs."
echo "Packages: ${packages[*]}"

sudo -v
sudo apt-get update
sudo apt-get install -y "${packages[@]}"

if systemctl list-unit-files libvirtd.service >/dev/null 2>&1; then
  sudo systemctl enable --now libvirtd
elif systemctl list-unit-files virtqemud.service >/dev/null 2>&1; then
  sudo systemctl enable --now virtqemud
fi

for group in libvirt kvm; do
  if getent group "${group}" >/dev/null 2>&1; then
    sudo usermod -aG "${group}" "${USER}"
    echo "added ${USER} to ${group}"
  else
    echo "group not present after install: ${group}"
  fi
done

echo "Dependency installation complete."
echo "Log out and log back in, or start a new shell with refreshed groups, then run:"
echo "  multi-host-lab/scripts/run_15node_setup.sh"
