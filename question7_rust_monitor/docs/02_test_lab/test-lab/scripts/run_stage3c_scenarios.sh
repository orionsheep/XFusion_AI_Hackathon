#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
PROJECT_ROOT="$(cd -- "$LAB_ROOT/../rust-sysmonitor-ai" && pwd)"
CONFIG="$LAB_ROOT/configs/sysmonitor-full-demo.toml"
STAMP="$(date +%Y%m%d-%H%M%S)"
EVIDENCE_DIR="$LAB_ROOT/evidence/stage3c/$STAMP"
LOG_DIR="$LAB_ROOT/logs"
LOG_FILE="$LOG_DIR/stage3c_scenarios.log"
mkdir -p "$EVIDENCE_DIR" "$LOG_DIR"
exec > >(tee -a "$EVIDENCE_DIR/run.log" "$LOG_FILE") 2>&1

run_cargo_once() {
  local collector="$1"
  echo "[$(date -Is)] cargo once collector=$collector"
  (cd "$PROJECT_ROOT" && cargo run -- once --collector "$collector" --config "$CONFIG")
}

wait_for_pid() {
  local pid="$1"
  if ! wait "$pid"; then
    echo "warning: background scenario pid=$pid exited non-zero"
  fi
}

echo "[$(date -Is)] Stage 3C scenarios: File Event, Network Dummy, I/O Delay, Custom"
"$SCRIPT_DIR/trigger_file_event.sh"
run_cargo_once file_watch | tee "$EVIDENCE_DIR/once_file_watch.json"

"$SCRIPT_DIR/trigger_network_dummy.sh"
run_cargo_once network | tee "$EVIDENCE_DIR/once_network.json"

findmnt -rn --target /mnt/sysmonitor-disk-test >/dev/null
"$SCRIPT_DIR/trigger_iodelay.sh" &
IO_PID=$!
sleep 8
run_cargo_once iodelay | tee "$EVIDENCE_DIR/once_iodelay.json"
wait_for_pid "$IO_PID"

"$SCRIPT_DIR/trigger_custom_fail.sh"
run_cargo_once custom | tee "$EVIDENCE_DIR/once_custom_fail.json"
"$SCRIPT_DIR/recover_custom_fail.sh"
run_cargo_once custom | tee "$EVIDENCE_DIR/once_custom_recover.json"

cp -a "$LAB_ROOT/logs" "$EVIDENCE_DIR/logs"
echo "[$(date -Is)] Stage 3C evidence written to $EVIDENCE_DIR"
