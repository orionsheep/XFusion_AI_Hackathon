#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
LOG_DIR="$LAB_ROOT/logs"
LOG_FILE="$LOG_DIR/disk_full.log"
TARGET="/mnt/sysmonitor-disk-test"
MB=1500
CLEANUP=false

mkdir -p "$LOG_DIR"
exec > >(tee -a "$LOG_FILE") 2>&1

usage() {
  echo "usage: $0 [--target DIR] [--mb N] [--cleanup]"
}

while (($# > 0)); do
  case "$1" in
    --target)
      TARGET="${2:?missing value for --target}"
      shift 2
      ;;
    --mb)
      MB="${2:?missing value for --mb}"
      shift 2
      ;;
    --cleanup)
      CLEANUP=true
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "unknown argument: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

if ! [[ "$MB" =~ ^[0-9]+$ ]] || ((MB < 1)); then
  echo "--mb must be a positive integer" >&2
  exit 2
fi

TARGET="$(readlink -m "$TARGET")"
case "$TARGET" in
  /mnt/sysmonitor-disk-test|/mnt/sysmonitor-disk-test/*|"$LAB_ROOT"/*) ;;
  *)
    echo "refusing to write outside /mnt/sysmonitor-disk-test or $LAB_ROOT: $TARGET" >&2
    exit 3
    ;;
esac

if [[ "$TARGET" == "/" || "$TARGET" == "/home" || "$TARGET" == "/home/"* ]]; then
  case "$TARGET" in
    "$LAB_ROOT"/*) ;;
    *)
      echo "refusing unsafe real filesystem target: $TARGET" >&2
      exit 3
      ;;
  esac
fi

mkdir -p "$TARGET"
FILL_FILE="$TARGET/fill.bin"

echo "[$(date -Is)] disk usage before write"
df -h "$TARGET"
echo "[$(date -Is)] writing ${MB}MB to $FILL_FILE"

if command -v fallocate >/dev/null 2>&1; then
  fallocate -l "${MB}M" "$FILL_FILE"
else
  dd if=/dev/zero of="$FILL_FILE" bs=1M count="$MB" status=progress
fi

sync "$FILL_FILE" || sync
echo "[$(date -Is)] disk usage after write"
df -h "$TARGET"

if [[ "$CLEANUP" == true ]]; then
  echo "[$(date -Is)] cleanup requested; removing $FILL_FILE"
  rm -f "$FILL_FILE"
  df -h "$TARGET"
fi

