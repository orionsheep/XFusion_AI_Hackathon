#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
LOG_DIR="$LAB_ROOT/logs"
LOG_FILE="$LOG_DIR/process_down.log"
SERVICE_NAME="rust-sysmonitor-demo-worker.service"
MODE="stop"

mkdir -p "$LOG_DIR"
exec > >(tee -a "$LOG_FILE") 2>&1

while (($# > 0)); do
  case "$1" in
    --mode)
      MODE="${2:?missing value for --mode}"
      shift 2
      ;;
    *)
      echo "unknown argument: $1" >&2
      exit 2
      ;;
  esac
done

echo "[$(date -Is)] triggering process down mode=$MODE service=$SERVICE_NAME"
case "$MODE" in
  stop)
    sudo systemctl stop "$SERVICE_NAME"
    ;;
  kill)
    sudo systemctl kill --signal=SIGKILL "$SERVICE_NAME" || true
    ;;
  *)
    echo "--mode must be stop or kill" >&2
    exit 2
    ;;
esac

sudo systemctl status "$SERVICE_NAME" --no-pager || true
pgrep -a -f demo-worker.sh || true

