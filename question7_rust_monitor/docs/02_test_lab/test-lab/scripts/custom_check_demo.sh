#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
LOG_DIR="$LAB_ROOT/logs"
LOG_FILE="$LOG_DIR/custom_check_demo.log"
mkdir -p "$LOG_DIR"

if [[ -f /tmp/sysmonitor-custom-fail ]]; then
  echo "FAIL" | tee -a "$LOG_FILE"
  exit 2
fi

echo "OK" | tee -a "$LOG_FILE"
