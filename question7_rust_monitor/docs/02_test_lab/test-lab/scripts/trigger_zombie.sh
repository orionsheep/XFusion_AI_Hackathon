#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
LOG_DIR="$LAB_ROOT/logs"
LOG_FILE="$LOG_DIR/zombie.log"
ZOMBIE_BIN="$SCRIPT_DIR/zombie"

mkdir -p "$LOG_DIR"
exec > >(tee -a "$LOG_FILE") 2>&1

if [[ ! -x "$ZOMBIE_BIN" ]]; then
  "$SCRIPT_DIR/build_zombie.sh"
fi

echo "[$(date -Is)] launching zombie helper"
"$ZOMBIE_BIN" &
PARENT_PID=$!
sleep 1
echo "zombie helper parent pid=$PARENT_PID"
echo "Z-state processes:"
ps -eo pid,ppid,stat,cmd | awk '$3 ~ /Z/ || NR == 1 {print}'
echo "To clean up this scenario manually: kill $PARENT_PID"

