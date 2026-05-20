#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
PROJECT_ROOT="$(cd -- "$LAB_ROOT/../rust-sysmonitor-ai" && pwd)"
CONFIG="$LAB_ROOT/configs/sysmonitor-full-demo.toml"
STAMP="$(date +%Y%m%d-%H%M%S)"
EVIDENCE_DIR="$LAB_ROOT/evidence/stage3b/$STAMP"
LOG_DIR="$LAB_ROOT/logs"
LOG_FILE="$LOG_DIR/stage3b_scenarios.log"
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

echo "[$(date -Is)] Stage 3B scenarios: Process, Thread, FD, Zombie"
if ! systemctl is-enabled rust-sysmonitor-demo-worker.service >/dev/null 2>&1; then
  echo "demo service is not installed; run scripts/install_demo_service.sh first" >&2
  exit 1
fi

run_cargo_once process | tee "$EVIDENCE_DIR/once_process_before.json"
"$SCRIPT_DIR/trigger_process_down.sh" --mode stop
run_cargo_once process | tee "$EVIDENCE_DIR/once_process_down.json"
"$SCRIPT_DIR/recover_demo_service.sh"
run_cargo_once process | tee "$EVIDENCE_DIR/once_process_recovered.json"

python3 "$SCRIPT_DIR/trigger_thread_storm.py" --threads "${THREADS:-500}" --duration "${THREAD_DURATION:-60}" &
THREAD_PID=$!
sleep 5
run_cargo_once process | tee "$EVIDENCE_DIR/once_process_thread_storm.json"
wait_for_pid "$THREAD_PID"

python3 "$SCRIPT_DIR/trigger_fd_leak.py" --count "${FD_COUNT:-5000}" --duration "${FD_DURATION:-60}" &
FD_PID=$!
sleep 5
run_cargo_once fd | tee "$EVIDENCE_DIR/once_fd_leak.json"
wait_for_pid "$FD_PID"

"$SCRIPT_DIR/trigger_zombie.sh"
run_cargo_once zombie | tee "$EVIDENCE_DIR/once_zombie.json"
pkill -f "$SCRIPT_DIR/zombie" || true

cp -a "$LAB_ROOT/logs" "$EVIDENCE_DIR/logs"
echo "[$(date -Is)] Stage 3B evidence written to $EVIDENCE_DIR"
