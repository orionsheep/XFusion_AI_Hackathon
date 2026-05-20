#!/usr/bin/env bash
set -euo pipefail

VPS="root@39.107.221.247"
REMOTE_BIND="127.0.0.1"
AGENT_PORT="1333"

start_agent_tunnel() {
  local remote_port="$1"
  local vm_ip="$2"
  local name="$3"

  if ssh -o BatchMode=yes -o ConnectTimeout=8 "$VPS" "ss -ltn | grep -q '${REMOTE_BIND}:${remote_port} '"; then
    echo "agent tunnel already listening: ${name} ${REMOTE_BIND}:${remote_port}"
    return 0
  fi

  autossh -M 0 -f -N \
    -o ExitOnForwardFailure=yes \
    -o ServerAliveInterval=30 \
    -o ServerAliveCountMax=3 \
    -o StrictHostKeyChecking=accept-new \
    -R "${REMOTE_BIND}:${remote_port}:${vm_ip}:${AGENT_PORT}" \
    "$VPS"

  echo "started agent tunnel: ${name} ${REMOTE_BIND}:${remote_port} -> ${vm_ip}:${AGENT_PORT}"
}

start_agent_tunnel 19110 192.168.150.10 controller
start_agent_tunnel 19111 192.168.150.11 vm-web-1
start_agent_tunnel 19112 192.168.150.12 vm-web-2
start_agent_tunnel 19113 192.168.150.13 vm-app-1
start_agent_tunnel 19114 192.168.150.14 vm-app-2
start_agent_tunnel 19115 192.168.150.15 vm-db-1
start_agent_tunnel 19116 192.168.150.16 vm-db-2
start_agent_tunnel 19117 192.168.150.17 vm-cache-1
start_agent_tunnel 19118 192.168.150.18 vm-cache-2
start_agent_tunnel 19119 192.168.150.19 vm-queue-1
start_agent_tunnel 19120 192.168.150.20 vm-ops-1
start_agent_tunnel 19121 192.168.150.21 vm-ops-2
start_agent_tunnel 19122 192.168.150.22 vm-edge-1
start_agent_tunnel 19123 192.168.150.23 vm-edge-2
start_agent_tunnel 19124 192.168.150.24 vm-edge-3
