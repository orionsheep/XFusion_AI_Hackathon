#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
PROJECT_ROOT="$(cd -- "$LAB_ROOT/../rust-sysmonitor-ai" && pwd)"
CONFIG="$LAB_ROOT/configs/sysmonitor-full-demo.toml"
STAMP="$(date +%Y%m%d-%H%M%S)"
EVIDENCE_DIR="$LAB_ROOT/evidence/stability/$STAMP"
LOG_DIR="$LAB_ROOT/logs"
LOG_FILE="$LOG_DIR/stability_30min.log"
DURATION_SECONDS="${DURATION_SECONDS:-1800}"
INTERVAL_SECONDS="${INTERVAL_SECONDS:-300}"
MONITOR_PID=""

mkdir -p "$EVIDENCE_DIR" "$LOG_DIR"
exec > >(tee -a "$EVIDENCE_DIR/run.log" "$LOG_FILE") 2>&1

cleanup() {
  if [[ -n "$MONITOR_PID" ]] && kill -0 "$MONITOR_PID" >/dev/null 2>&1; then
    echo "[$(date -Is)] stopping rust-sysmonitor pid=$MONITOR_PID"
    kill -TERM "$MONITOR_PID" || true
    wait "$MONITOR_PID" || true
  fi
  "$SCRIPT_DIR/recover_custom_fail.sh" || true
}
trap cleanup EXIT INT TERM

echo "[$(date -Is)] starting 30 minute stability run"
(cd "$PROJECT_ROOT" && cargo run -- run --config "$CONFIG") > "$EVIDENCE_DIR/daemon.log" 2>&1 &
MONITOR_PID=$!
echo "rust-sysmonitor pid=$MONITOR_PID"
sleep 10

END_AT=$((SECONDS + DURATION_SECONDS))
ROUND=0
while ((SECONDS < END_AT)); do
  ROUND=$((ROUND + 1))
  ROUND_DIR="$EVIDENCE_DIR/round_$ROUND"
  mkdir -p "$ROUND_DIR"
  echo "[$(date -Is)] stability round=$ROUND"

  "$SCRIPT_DIR/trigger_cpu.sh" --workers 1 --duration 20 > "$ROUND_DIR/cpu.log" 2>&1 || true
  "$SCRIPT_DIR/trigger_file_event.sh" > "$ROUND_DIR/file_event.log" 2>&1 || true
  "$SCRIPT_DIR/trigger_custom_fail.sh" > "$ROUND_DIR/custom_fail.log" 2>&1 || true
  sleep 5
  "$SCRIPT_DIR/recover_custom_fail.sh" > "$ROUND_DIR/custom_recover.log" 2>&1 || true

  if kill -0 "$MONITOR_PID" >/dev/null 2>&1; then
    echo "[$(date -Is)] sending SIGHUP to pid=$MONITOR_PID"
    kill -HUP "$MONITOR_PID" || true
  else
    echo "rust-sysmonitor exited before stability run completed" >&2
    break
  fi

  sleep "$INTERVAL_SECONDS"
done

echo "[$(date -Is)] stability run complete"
