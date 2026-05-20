#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LAB_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
PROJECT_ROOT="$(cd "${LAB_DIR}/.." && pwd)"

NETWORK_NAME="sysmonitor-net"
NETWORK_BRIDGE="virbr150"
NETWORK_CIDR="192.168.150.0/24"
NETWORK_GATEWAY="192.168.150.1"
NETWORK_NETMASK="255.255.255.0"

SSH_USER="xfusion"
SSH_KEY="${LAB_DIR}/keys/sysmon_vm_ed25519"
SSH_PUB_KEY="${SSH_KEY}.pub"
KNOWN_HOSTS="${LAB_DIR}/logs/known_hosts"
HOST_MACHINE="$(uname -m)"
case "${HOST_MACHINE}" in
  x86_64|amd64)
    CLOUD_IMAGE_ARCH="amd64"
    ;;
  aarch64|arm64)
    CLOUD_IMAGE_ARCH="arm64"
    ;;
  *)
    CLOUD_IMAGE_ARCH="${HOST_MACHINE}"
    ;;
esac
LIBVIRT_IMAGE_ROOT="${LIBVIRT_IMAGE_ROOT:-/var/lib/libvirt/images/sysmonitor-lab}"
BASE_IMAGE_DIR="${LIBVIRT_IMAGE_ROOT}/base"
BASE_IMAGE="${BASE_IMAGE_DIR}/ubuntu-24.04-server-cloudimg-${CLOUD_IMAGE_ARCH}.img"
DISK_DIR="${LIBVIRT_IMAGE_ROOT}/disks"
SEED_DIR="${LIBVIRT_IMAGE_ROOT}/seeds"
SNAPSHOT_DIR="${LIBVIRT_IMAGE_ROOT}/snapshots"
CLOUD_INIT_DIR="${LAB_DIR}/cloud-init"
LOG_DIR="${LAB_DIR}/logs"
EVIDENCE_DIR="${LAB_DIR}/evidence"
AGENT_PORT=9100

VM_NAMES=(
  controller
  vm-web-1
  vm-web-2
  vm-app-1
  vm-app-2
  vm-db-1
  vm-db-2
  vm-cache-1
  vm-cache-2
  vm-queue-1
  vm-ops-1
  vm-ops-2
  vm-edge-1
  vm-edge-2
  vm-edge-3
)

declare -A VM_ROLE=(
  [controller]="control-plane"
  [vm-web-1]="web"
  [vm-web-2]="web"
  [vm-app-1]="app-api"
  [vm-app-2]="app-worker"
  [vm-db-1]="database-primary"
  [vm-db-2]="database-replica"
  [vm-cache-1]="cache-primary"
  [vm-cache-2]="cache-replica"
  [vm-queue-1]="message-queue"
  [vm-ops-1]="ops-chaos"
  [vm-ops-2]="ops-network-io"
  [vm-edge-1]="edge-node"
  [vm-edge-2]="edge-node"
  [vm-edge-3]="edge-node"
)

declare -A VM_IP=(
  [controller]="192.168.150.10"
  [vm-web-1]="192.168.150.11"
  [vm-web-2]="192.168.150.12"
  [vm-app-1]="192.168.150.13"
  [vm-app-2]="192.168.150.14"
  [vm-db-1]="192.168.150.15"
  [vm-db-2]="192.168.150.16"
  [vm-cache-1]="192.168.150.17"
  [vm-cache-2]="192.168.150.18"
  [vm-queue-1]="192.168.150.19"
  [vm-ops-1]="192.168.150.20"
  [vm-ops-2]="192.168.150.21"
  [vm-edge-1]="192.168.150.22"
  [vm-edge-2]="192.168.150.23"
  [vm-edge-3]="192.168.150.24"
)

declare -A VM_MAC=(
  [controller]="52:54:00:50:00:10"
  [vm-web-1]="52:54:00:50:00:11"
  [vm-web-2]="52:54:00:50:00:12"
  [vm-app-1]="52:54:00:50:00:13"
  [vm-app-2]="52:54:00:50:00:14"
  [vm-db-1]="52:54:00:50:00:15"
  [vm-db-2]="52:54:00:50:00:16"
  [vm-cache-1]="52:54:00:50:00:17"
  [vm-cache-2]="52:54:00:50:00:18"
  [vm-queue-1]="52:54:00:50:00:19"
  [vm-ops-1]="52:54:00:50:00:20"
  [vm-ops-2]="52:54:00:50:00:21"
  [vm-edge-1]="52:54:00:50:00:22"
  [vm-edge-2]="52:54:00:50:00:23"
  [vm-edge-3]="52:54:00:50:00:24"
)

declare -A VM_VCPUS=(
  [controller]=4
  [vm-web-1]=2
  [vm-web-2]=2
  [vm-app-1]=3
  [vm-app-2]=3
  [vm-db-1]=4
  [vm-db-2]=3
  [vm-cache-1]=3
  [vm-cache-2]=2
  [vm-queue-1]=2
  [vm-ops-1]=2
  [vm-ops-2]=2
  [vm-edge-1]=1
  [vm-edge-2]=1
  [vm-edge-3]=1
)

declare -A VM_MEMORY_MB=(
  [controller]=10240
  [vm-web-1]=4096
  [vm-web-2]=4096
  [vm-app-1]=6144
  [vm-app-2]=6144
  [vm-db-1]=12288
  [vm-db-2]=8192
  [vm-cache-1]=8192
  [vm-cache-2]=6144
  [vm-queue-1]=4096
  [vm-ops-1]=4096
  [vm-ops-2]=4096
  [vm-edge-1]=3072
  [vm-edge-2]=3072
  [vm-edge-3]=3072
)

declare -A VM_DISK_GB=(
  [controller]=60
  [vm-web-1]=30
  [vm-web-2]=30
  [vm-app-1]=40
  [vm-app-2]=40
  [vm-db-1]=80
  [vm-db-2]=60
  [vm-cache-1]=40
  [vm-cache-2]=40
  [vm-queue-1]=30
  [vm-ops-1]=30
  [vm-ops-2]=30
  [vm-edge-1]=25
  [vm-edge-2]=25
  [vm-edge-3]=25
)

TOTAL_VCPUS=35
TOTAL_MEMORY_MB=87040
TOTAL_DISK_GB=585
HOST_RESERVED_MEMORY_MB=24576

ensure_lab_dirs() {
  mkdir -p "${LAB_DIR}/keys" "${LOG_DIR}" "${CLOUD_INIT_DIR}" "${BASE_IMAGE_DIR}" "${DISK_DIR}" "${SEED_DIR}" "${SNAPSHOT_DIR}" "${EVIDENCE_DIR}"
  touch "${KNOWN_HOSTS}"
  chmod 600 "${KNOWN_HOSTS}" 2>/dev/null || true
}

vm_disk_path() {
  local vm="$1"
  printf '%s/%s.qcow2\n' "${DISK_DIR}" "${vm}"
}

vm_seed_path() {
  local vm="$1"
  printf '%s/%s-seed.iso\n' "${SEED_DIR}" "${vm}"
}

ssh_opts() {
  printf '%s\n' \
    -o BatchMode=yes \
    -o IdentitiesOnly=yes \
    -o StrictHostKeyChecking=no \
    -o UserKnownHostsFile="${KNOWN_HOSTS}" \
    -o ConnectTimeout=5 \
    -i "${SSH_KEY}"
}

run_vm_ssh() {
  local vm="$1"
  shift
  ssh $(ssh_opts) "${SSH_USER}@${VM_IP[$vm]}" "$@"
}

require_cmd() {
  local cmd="$1"
  if ! command -v "${cmd}" >/dev/null 2>&1; then
    echo "missing required command: ${cmd}" >&2
    return 1
  fi
}

network_xml_path() {
  printf '%s/sysmonitor-net-15nodes.xml\n' "${LOG_DIR}"
}

generate_network_xml() {
  local out="$1"
  {
    cat <<XML
<network>
  <name>${NETWORK_NAME}</name>
  <forward mode='nat'/>
  <bridge name='${NETWORK_BRIDGE}' stp='on' delay='0'/>
  <ip address='${NETWORK_GATEWAY}' netmask='${NETWORK_NETMASK}'>
    <dhcp>
      <range start='192.168.150.100' end='192.168.150.254'/>
XML
    local vm
    for vm in "${VM_NAMES[@]}"; do
      printf "      <host mac='%s' name='%s' ip='%s'/>\n" "${VM_MAC[$vm]}" "${vm}" "${VM_IP[$vm]}"
    done
    cat <<XML
    </dhcp>
  </ip>
</network>
XML
  } >"${out}"
}
