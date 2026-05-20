#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
LOG_DIR="$LAB_ROOT/logs"
LOG_FILE="$LOG_DIR/recover_disk_full.log"
TARGET="/mnt/sysmonitor-disk-test"
FILL_FILE="$TARGET/fill.bin"

mkdir -p "$LOG_DIR"
exec > >(tee -a "$LOG_FILE") 2>&1

echo "[$(date -Is)] removing $FILL_FILE"
rm -f "$FILL_FILE"
df -h "$TARGET" || true

