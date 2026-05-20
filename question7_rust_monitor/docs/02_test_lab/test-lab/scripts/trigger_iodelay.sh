#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
LOG_DIR="$LAB_ROOT/logs"
LOG_FILE="$LOG_DIR/iodelay.log"
TARGET="/mnt/sysmonitor-disk-test"

mkdir -p "$LOG_DIR"
exec > >(tee -a "$LOG_FILE") 2>&1

while (($# > 0)); do
  case "$1" in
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

TARGET="$(readlink -m "$TARGET")"
case "$TARGET" in
  /mnt/sysmonitor-disk-test|/mnt/sysmonitor-disk-test/*) ;;
  *)
    echo "refusing to run I/O delay outside /mnt/sysmonitor-disk-test: $TARGET" >&2
    exit 3
    ;;
esac

mkdir -p "$TARGET"
echo "[$(date -Is)] I/O delay target=$TARGET"
df -h "$TARGET"

if command -v fio >/dev/null 2>&1; then
  fio --name=sysmonitor-iodelay \
    --directory="$TARGET" \
    --size=512M \
    --rw=randwrite \
    --bs=4k \
    --iodepth=32 \
    --numjobs=2 \
    --runtime=60 \
    --time_based \
    --group_reporting
else
  echo "fio not found; using dd direct-write fallback"
  dd if=/dev/zero of="$TARGET/iodelay-dd.bin" bs=4M count=128 oflag=direct status=progress
fi

df -h "$TARGET"
echo "[$(date -Is)] I/O delay scenario complete"

