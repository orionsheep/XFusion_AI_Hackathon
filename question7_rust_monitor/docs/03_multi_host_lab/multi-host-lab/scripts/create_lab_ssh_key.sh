#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

ensure_lab_dirs

if [[ -f "${SSH_KEY}" && -f "${SSH_PUB_KEY}" ]]; then
  echo "skip: SSH key already exists at ${SSH_KEY}"
else
  rm -f "${SSH_KEY}" "${SSH_PUB_KEY}"
  ssh-keygen -t ed25519 -N "" -f "${SSH_KEY}" -C "rust-sysmonitor-ai-multi-host-lab" >/dev/null
  echo "created: ${SSH_KEY}"
fi

chmod 600 "${SSH_KEY}"
chmod 644 "${SSH_PUB_KEY}"
echo "public_key=${SSH_PUB_KEY}"
