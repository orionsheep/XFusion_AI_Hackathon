#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
LOG_DIR="$LAB_ROOT/logs"
LOG_FILE="$LOG_DIR/install_demo_service.log"
SERVICE_NAME="rust-sysmonitor-demo-worker.service"
SERVICE_SRC="$LAB_ROOT/services/$SERVICE_NAME"

mkdir -p "$LOG_DIR"
exec > >(tee -a "$LOG_FILE") 2>&1

echo "[$(date -Is)] installing $SERVICE_NAME"
chmod +x "$LAB_ROOT/services/demo-worker.sh"
sudo cp "$SERVICE_SRC" "/etc/systemd/system/$SERVICE_NAME"
sudo systemctl daemon-reload
sudo systemctl enable --now "$SERVICE_NAME"
sudo systemctl status "$SERVICE_NAME" --no-pager

