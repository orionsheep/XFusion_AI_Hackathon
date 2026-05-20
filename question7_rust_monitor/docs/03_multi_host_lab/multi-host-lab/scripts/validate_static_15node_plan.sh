#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

vm_plan="${LAB_DIR}/inventory/vm_plan.toml"
hosts_toml="${LAB_DIR}/inventory/hosts.toml"
ssh_config="${LAB_DIR}/inventory/ssh_config"
network_xml="$(mktemp)"
generate_network_xml "${network_xml}"

failures=0

check_contains() {
  local file="$1"
  local text="$2"
  local label="$3"
  if grep -Fq "${text}" "${file}"; then
    echo "ok: ${label}"
  else
    echo "FAIL: ${label} missing '${text}' in ${file}"
    failures=$((failures + 1))
  fi
}

check_count() {
  local expected="$1"
  local actual="$2"
  local label="$3"
  if [[ "${actual}" == "${expected}" ]]; then
    echo "ok: ${label}=${actual}"
  else
    echo "FAIL: ${label} expected=${expected} actual=${actual}"
    failures=$((failures + 1))
  fi
}

check_count 15 "$(grep -c '^\[\[vms\]\]' "${vm_plan}")" "vm_plan_vms"
check_count 15 "$(grep -c '^\[\[hosts\]\]' "${hosts_toml}")" "hosts_toml_hosts"
check_count 15 "$(grep -c '^Host ' "${ssh_config}")" "ssh_config_hosts"
check_count 15 "$(grep -c '<host mac=' "${network_xml}")" "network_dhcp_hosts"

check_contains "${vm_plan}" 'name = "sysmonitor-net"' "network name"
check_contains "${vm_plan}" 'bridge = "virbr150"' "network bridge"
check_contains "${vm_plan}" 'cidr = "192.168.150.0/24"' "network cidr"
check_contains "${vm_plan}" 'gateway = "192.168.150.1"' "network gateway"

for vm in "${VM_NAMES[@]}"; do
  check_contains "${vm_plan}" "name = \"${vm}\"" "vm_plan ${vm} name"
  check_contains "${vm_plan}" "role = \"${VM_ROLE[$vm]}\"" "vm_plan ${vm} role"
  check_contains "${vm_plan}" "ip = \"${VM_IP[$vm]}\"" "vm_plan ${vm} ip"
  check_contains "${vm_plan}" "vcpus = ${VM_VCPUS[$vm]}" "vm_plan ${vm} vcpus"
  check_contains "${vm_plan}" "memory_mb = ${VM_MEMORY_MB[$vm]}" "vm_plan ${vm} memory"
  check_contains "${vm_plan}" "disk_gb = ${VM_DISK_GB[$vm]}" "vm_plan ${vm} disk"
  check_contains "${vm_plan}" "mac = \"${VM_MAC[$vm]}\"" "vm_plan ${vm} mac"

  check_contains "${hosts_toml}" "host_id = \"${vm}\"" "hosts ${vm} host_id"
  check_contains "${hosts_toml}" "ip = \"${VM_IP[$vm]}\"" "hosts ${vm} ip"
  check_contains "${hosts_toml}" 'ssh_user = "xfusion"' "hosts ${vm} ssh_user"
  check_contains "${hosts_toml}" 'agent_port = 9100' "hosts ${vm} agent_port"

  check_contains "${ssh_config}" "Host ${vm}" "ssh_config ${vm} host"
  check_contains "${ssh_config}" "HostName ${VM_IP[$vm]}" "ssh_config ${vm} hostname"

  check_contains "${network_xml}" "<host mac='${VM_MAC[$vm]}' name='${vm}' ip='${VM_IP[$vm]}'/>" "network ${vm} dhcp host"
done

rm -f "${network_xml}"

if (( failures > 0 )); then
  echo "static_plan_validation_failures=${failures}"
  exit 1
fi

echo "static_plan_validation_ok=true"
