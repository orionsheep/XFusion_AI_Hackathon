#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

ensure_lab_dirs

failures=0
for vm in "${VM_NAMES[@]}"; do
  role_file="$(mktemp)"
  cat >"${role_file}" <<EOF
host_id=${vm}
role=${VM_ROLE[$vm]}
lab=rust-sysmonitor-ai-multi-host
fleet_size=15
EOF
  if ssh $(ssh_opts) "${SSH_USER}@${VM_IP[$vm]}" "sudo tee /etc/sysmonitor-lab-role >/dev/null" <"${role_file}"; then
    echo "marked: ${vm}"
  else
    echo "mark_failed: ${vm}"
    failures=$((failures + 1))
  fi
  rm -f "${role_file}"
done

if (( failures > 0 )); then
  echo "mark_failures=${failures}"
  exit 1
fi

echo "mark_roles_ok=true"
