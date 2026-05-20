#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

ensure_lab_dirs
IMAGE_URL="${IMAGE_URL:-https://cloud-images.ubuntu.com/noble/current/noble-server-cloudimg-${CLOUD_IMAGE_ARCH}.img}"
tmp_image="${BASE_IMAGE}.tmp"

if [[ -s "${BASE_IMAGE}" ]]; then
  echo "skip: cloud image already exists at ${BASE_IMAGE}"
else
  echo "host_machine=${HOST_MACHINE} cloud_image_arch=${CLOUD_IMAGE_ARCH}"
  echo "downloading: ${IMAGE_URL}"
  if command -v curl >/dev/null 2>&1; then
    curl -L --fail --retry 3 -o "${tmp_image}" "${IMAGE_URL}"
  elif command -v wget >/dev/null 2>&1; then
    wget -O "${tmp_image}" "${IMAGE_URL}"
  else
    echo "missing curl or wget" >&2
    exit 1
  fi
  mv "${tmp_image}" "${BASE_IMAGE}"
  echo "created: ${BASE_IMAGE}"
fi

if command -v qemu-img >/dev/null 2>&1; then
  qemu-img info "${BASE_IMAGE}"
else
  echo "WARN: qemu-img not found; cloud image downloaded but cannot inspect it"
fi
