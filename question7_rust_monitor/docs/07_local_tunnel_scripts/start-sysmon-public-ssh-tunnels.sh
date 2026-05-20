#!/usr/bin/env bash
set -euo pipefail

VPS="root@39.107.221.247"

start_ssh_tunnel() {
  local port="$1"
  local vm_ip="$2"
  if ssh -o BatchMode=yes -o ConnectTimeout=8 "$VPS" "ss -ltn | grep -q ':${port} '"; then
    echo "port ${port} already listening on VPS"
    return 0
  fi
  autossh -M 0 -f -N \
    -o ExitOnForwardFailure=yes \
    -o ServerAliveInterval=30 \
    -o ServerAliveCountMax=3 \
    -o StrictHostKeyChecking=accept-new \
    -R "0.0.0.0:${port}:${vm_ip}:22" \
    "$VPS"
  echo "started ${port} -> ${vm_ip}:22"
}

start_ssh_tunnel 19988 192.168.150.11
start_ssh_tunnel 19989 192.168.150.13
start_ssh_tunnel 19990 192.168.150.15
