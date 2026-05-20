#!/usr/bin/env bash
set -u -o pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
LOG_DIR="$LAB_ROOT/logs"
LOG_FILE="$LOG_DIR/install_tools_ubuntu.log"
mkdir -p "$LOG_DIR"
exec > >(tee -a "$LOG_FILE") 2>&1

PACKAGES=(
  build-essential
  curl
  git
  jq
  stress-ng
  sysstat
  procps
  psmisc
  lsof
  iproute2
  iputils-ping
  inotify-tools
  bc
  python3
  gcc
  fio
)

echo "[$(date -Is)] installing optional test-lab tools"

if ! command -v apt-get >/dev/null 2>&1; then
  echo "apt-get not found; this helper is intended for Ubuntu/Debian hosts"
  exit 0
fi

if ! sudo apt-get update; then
  echo "warning: apt-get update failed; continuing with best-effort package installs"
fi

failed=()
for package in "${PACKAGES[@]}"; do
  echo "[$(date -Is)] installing $package"
  if ! sudo DEBIAN_FRONTEND=noninteractive apt-get install -y "$package"; then
    echo "warning: failed to install $package"
    failed+=("$package")
  fi
done

if ((${#failed[@]} > 0)); then
  echo "completed with package install failures: ${failed[*]}"
else
  echo "all requested packages installed"
fi

