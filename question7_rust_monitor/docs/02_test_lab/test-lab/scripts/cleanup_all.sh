#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
LOG_DIR="$LAB_ROOT/logs"
LOG_FILE="$LOG_DIR/cleanup_all.log"
mkdir -p "$LOG_DIR"
exec > >(tee -a "$LOG_FILE") 2>&1

echo "[$(date -Is)] cleanup started"

if command -v systemctl >/dev/null 2>&1; then
  sudo systemctl stop rust-sysmonitor-demo-worker.service || true
fi

sudo ip link delete xmon0 >/dev/null 2>&1 || true
rm -f /mnt/sysmonitor-disk-test/fill.bin || true
rm -f /mnt/sysmonitor-disk-test/iodelay-dd.bin || true
rm -rf /mnt/sysmonitor-inode-test/files || true
rm -rf /tmp/sysmonitor-fd-leak || true
rm -f /tmp/sysmonitor-custom-fail || true
pkill -f "$SCRIPT_DIR/zombie" || true

if findmnt -rn --target /mnt/sysmonitor-disk-test >/dev/null 2>&1; then
  sudo umount /mnt/sysmonitor-disk-test || true
fi
if findmnt -rn --target /mnt/sysmonitor-inode-test >/dev/null 2>&1; then
  sudo umount /mnt/sysmonitor-inode-test || true
fi

echo "[$(date -Is)] cleanup finished; evidence directory was not deleted"

