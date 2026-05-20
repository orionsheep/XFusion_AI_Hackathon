#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
LOG_DIR="$LAB_ROOT/logs"
LOG_FILE="$LOG_DIR/inode_exhaustion.log"
TARGET="/mnt/sysmonitor-inode-test/files"
COUNT=3500

mkdir -p "$LOG_DIR"
exec > >(tee -a "$LOG_FILE") 2>&1

while (($# > 0)); do
  case "$1" in
    --count)
      COUNT="${2:?missing value for --count}"
      shift 2
      ;;
    --target)
      TARGET="${2:?missing value for --target}"
      shift 2
      ;;
    *)
      echo "unknown argument: $1" >&2
      exit 2
      ;;
  esac
done

if ! [[ "$COUNT" =~ ^[0-9]+$ ]] || ((COUNT < 1)); then
  echo "--count must be a positive integer" >&2
  exit 2
fi

TARGET="$(readlink -m "$TARGET")"
case "$TARGET" in
  /mnt/sysmonitor-inode-test|/mnt/sysmonitor-inode-test/*) ;;
  *)
    echo "refusing to create inode test files outside /mnt/sysmonitor-inode-test: $TARGET" >&2
    exit 3
    ;;
esac

mkdir -p "$TARGET"
echo "[$(date -Is)] inode usage before"
df -i "$TARGET"

echo "[$(date -Is)] creating $COUNT files in $TARGET"
for i in $(seq 1 "$COUNT"); do
  : > "$TARGET/f_$i"
  if ((i % 500 == 0)); then
    echo "created $i files"
  fi
done

echo "[$(date -Is)] inode usage after"
df -i "$TARGET"

