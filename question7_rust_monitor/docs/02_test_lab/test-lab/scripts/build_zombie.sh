#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
LOG_DIR="$LAB_ROOT/logs"
LOG_FILE="$LOG_DIR/build_zombie.log"

mkdir -p "$LOG_DIR"
exec > >(tee -a "$LOG_FILE") 2>&1

if ! command -v gcc >/dev/null 2>&1; then
  echo "gcc not found; install gcc or run install_tools_ubuntu.sh" >&2
  exit 1
fi

echo "[$(date -Is)] building zombie test helper"
gcc "$SCRIPT_DIR/zombie.c" -o "$SCRIPT_DIR/zombie"
ls -l "$SCRIPT_DIR/zombie"

