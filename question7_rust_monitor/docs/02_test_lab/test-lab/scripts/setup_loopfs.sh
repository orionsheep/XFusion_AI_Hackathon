#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
LOG_DIR="$LAB_ROOT/logs"
LOG_FILE="$LOG_DIR/setup_loopfs.log"
DISK_IMG="$LAB_ROOT/mounts/disk-test.img"
INODE_IMG="$LAB_ROOT/mounts/inode-test.img"
DISK_MOUNT="/mnt/sysmonitor-disk-test"
INODE_MOUNT="/mnt/sysmonitor-inode-test"

mkdir -p "$LOG_DIR" "$LAB_ROOT/mounts"
exec > >(tee -a "$LOG_FILE") 2>&1

require_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "missing required command: $1" >&2
    exit 1
  fi
}

is_mounted() {
  findmnt -rn --target "$1" >/dev/null 2>&1
}

create_image() {
  local image="$1"
  local size="$2"
  if [[ ! -f "$image" ]]; then
    echo "[$(date -Is)] creating image $image size=$size"
    truncate -s "$size" "$image"
  else
    echo "[$(date -Is)] image already exists: $image"
  fi
}

format_if_needed() {
  local image="$1"
  shift
  if blkid "$image" >/dev/null 2>&1; then
    echo "[$(date -Is)] image already formatted: $image"
  else
    echo "[$(date -Is)] formatting $image"
    "$@"
  fi
}

require_cmd truncate
require_cmd mkfs.ext4
require_cmd findmnt
require_cmd blkid
require_cmd df

echo "[$(date -Is)] setting up loopback filesystems"
create_image "$DISK_IMG" 2G
create_image "$INODE_IMG" 512M

format_if_needed "$DISK_IMG" mkfs.ext4 -F "$DISK_IMG"
format_if_needed "$INODE_IMG" mkfs.ext4 -F -N 4096 "$INODE_IMG"

sudo mkdir -p "$DISK_MOUNT" "$INODE_MOUNT"

if is_mounted "$DISK_MOUNT"; then
  echo "$DISK_MOUNT already mounted"
else
  sudo mount -o loop "$DISK_IMG" "$DISK_MOUNT"
fi

if is_mounted "$INODE_MOUNT"; then
  echo "$INODE_MOUNT already mounted"
else
  sudo mount -o loop "$INODE_IMG" "$INODE_MOUNT"
fi

sudo chown "$(id -u):$(id -g)" "$DISK_MOUNT" "$INODE_MOUNT"

echo "[$(date -Is)] disk usage"
df -h "$DISK_MOUNT" "$INODE_MOUNT"
echo "[$(date -Is)] inode usage"
df -i "$DISK_MOUNT" "$INODE_MOUNT"

