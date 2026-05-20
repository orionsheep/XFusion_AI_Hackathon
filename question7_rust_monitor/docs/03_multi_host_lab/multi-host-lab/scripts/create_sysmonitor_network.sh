#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

ensure_lab_dirs
LOG_FILE="${LOG_DIR}/create_sysmonitor_network.log"
exec > >(tee "${LOG_FILE}") 2>&1

require_cmd virsh

xml="$(network_xml_path)"
generate_network_xml "${xml}"
echo "generated desired network XML: ${xml}"

if ! virsh net-info "${NETWORK_NAME}" >/dev/null 2>&1; then
  echo "network ${NETWORK_NAME} does not exist; defining 15-host NAT network"
  virsh net-define "${xml}"
  virsh net-autostart "${NETWORK_NAME}"
  virsh net-start "${NETWORK_NAME}"
  virsh net-info "${NETWORK_NAME}"
  exit 0
fi

timestamp="$(date +%Y%m%d-%H%M%S)"
current_xml="${LOG_DIR}/${NETWORK_NAME}-current-${timestamp}.xml"
virsh net-dumpxml "${NETWORK_NAME}" >"${current_xml}"
echo "exported current network XML: ${current_xml}"

active="$(virsh net-info "${NETWORK_NAME}" | awk -F: '/^Active:/ {gsub(/^[ \t]+/, "", $2); print $2}')"
echo "network ${NETWORK_NAME} already exists active=${active}"
echo "Updating DHCP host entries with virsh net-update. If libvirt cannot update a running network, restart ${NETWORK_NAME} during a maintenance window."

update_failures=0
for vm in "${VM_NAMES[@]}"; do
  host_xml="<host mac='${VM_MAC[$vm]}' name='${vm}' ip='${VM_IP[$vm]}'/>"
  flags=(--config)
  if [[ "${active}" == "yes" ]]; then
    flags+=(--live)
  fi

  if grep -Fq "${VM_MAC[$vm]}" "${current_xml}"; then
    action="modify"
  else
    action="add-last"
  fi

  echo "${action}: ${vm} ${VM_IP[$vm]} ${VM_MAC[$vm]}"
  if ! virsh net-update "${NETWORK_NAME}" "${action}" ip-dhcp-host "${host_xml}" "${flags[@]}"; then
    if [[ "${action}" == "modify" ]]; then
      echo "WARN: modify failed for ${vm}; trying add-last in case the current entry was malformed or absent"
      if ! virsh net-update "${NETWORK_NAME}" add-last ip-dhcp-host "${host_xml}" "${flags[@]}"; then
        echo "FAIL: unable to update DHCP host for ${vm}"
        update_failures=$((update_failures + 1))
      fi
    else
      echo "FAIL: unable to add DHCP host for ${vm}"
      update_failures=$((update_failures + 1))
    fi
  fi
done

if [[ "${active}" != "yes" ]]; then
  echo "network exists but is inactive; starting ${NETWORK_NAME}"
  virsh net-start "${NETWORK_NAME}"
fi

virsh net-autostart "${NETWORK_NAME}"
virsh net-dumpxml "${NETWORK_NAME}" >"${LOG_DIR}/${NETWORK_NAME}-after-${timestamp}.xml"
virsh net-info "${NETWORK_NAME}"

if (( update_failures > 0 )); then
  echo "network_update_failures=${update_failures}"
  echo "Manual repair: compare ${current_xml} and ${xml}, then restart ${NETWORK_NAME} only after VM downtime is acceptable."
  exit 1
fi

echo "network_update_ok=true"
