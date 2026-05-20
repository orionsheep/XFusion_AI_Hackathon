#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
LOG_DIR="$LAB_ROOT/logs"
LOG_FILE="$LOG_DIR/custom_fail.log"

mkdir -p "$LOG_DIR"
exec > >(tee -a "$LOG_FILE") 2>&1

echo "[$(date -Is)] creating /tmp/sysmonitor-custom-fail"
touch /tmp/sysmonitor-custom-fail
"$SCRIPT_DIR/custom_check_demo.sh" || true

