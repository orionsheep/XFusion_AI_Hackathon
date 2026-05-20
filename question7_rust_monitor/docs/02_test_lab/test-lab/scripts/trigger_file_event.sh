#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
LOG_DIR="$LAB_ROOT/logs"
LOG_FILE="$LOG_DIR/file_event.log"
TARGET="$LAB_ROOT/demo-watch"

mkdir -p "$LOG_DIR"
exec > >(tee -a "$LOG_FILE") 2>&1

if (($# > 0)); then
  case "$1" in
    --target)
      TARGET="${2:?missing value for --target}"
      ;;
    *)
      echo "unknown argument: $1" >&2
      exit 2
      ;;
  esac
fi

echo "[$(date -Is)] file event target=$TARGET"
echo "mkdir -p $TARGET"
mkdir -p "$TARGET"
echo "touch a.txt"
touch "$TARGET/a.txt"
sleep 1
echo "append to a.txt"
echo "append $(date -Is)" >> "$TARGET/a.txt"
sleep 1
echo "mv a.txt b.txt"
mv "$TARGET/a.txt" "$TARGET/b.txt"
sleep 1
echo "rm b.txt"
rm -f "$TARGET/b.txt"
echo "[$(date -Is)] file event sequence complete"

