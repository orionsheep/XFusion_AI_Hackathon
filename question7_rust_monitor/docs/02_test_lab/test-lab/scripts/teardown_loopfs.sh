#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
LOG_DIR="$LAB_ROOT/logs"
LOG_FILE="$LOG_DIR/teardown_loopfs.log"
DISK_IMG="$LAB_ROOT/mounts/disk-test.img"
INODE_IMG="$LAB_ROOT/mounts/inode-test.img"
DELETE_IMAGES=false

mkdir -p "$LOG_DIR"
exec > >(tee -a "$LOG_FILE") 2>&1

for arg in "$@"; do
  case "$arg" in
    --delete-images) DELETE_IMAGES=true ;;
    *)
      echo "unknown argument: $arg" >&2
      exit 2
      ;;
  esac
done

unmount_if_mounted() {
  local mount_point="$1"
  if findmnt -rn --target "$mount_point" >/dev/null 2>&1; then
    echo "[$(date -Is)] unmounting $mount_point"
    sudo umount "$mount_point"
  else
    echo "[$(date -Is)] not mounted: $mount_point"
  fi
}

unmount_if_mounted /mnt/sysmonitor-disk-test
unmount_if_mounted /mnt/sysmonitor-inode-test

if [[ "$DELETE_IMAGES" == true ]]; then
  echo "[$(date -Is)] deleting loopback images"
  rm -f "$DISK_IMG" "$INODE_IMG"
else
  echo "[$(date -Is)] keeping loopback images; pass --delete-images to remove them"
fi

