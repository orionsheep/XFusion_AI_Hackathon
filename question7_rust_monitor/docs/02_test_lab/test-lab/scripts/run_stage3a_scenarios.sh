#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
PROJECT_ROOT="$(cd -- "$LAB_ROOT/../rust-sysmonitor-ai" && pwd)"
CONFIG="$LAB_ROOT/configs/sysmonitor-full-demo.toml"
STAMP="$(date +%Y%m%d-%H%M%S)"
EVIDENCE_DIR="$LAB_ROOT/evidence/stage3a/$STAMP"
LOG_DIR="$LAB_ROOT/logs"
LOG_FILE="$LOG_DIR/stage3a_scenarios.log"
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

echo "[$(date -Is)] Stage 3A scenarios: CPU, Memory, Disk, Inode"
findmnt -rn --target /mnt/sysmonitor-disk-test >/dev/null
findmnt -rn --target /mnt/sysmonitor-inode-test >/dev/null

run_cargo_once cpu | tee "$EVIDENCE_DIR/once_cpu_before.json"
run_cargo_once memory | tee "$EVIDENCE_DIR/once_memory_before.json"
run_cargo_once disk | tee "$EVIDENCE_DIR/once_disk_before.json"
run_cargo_once inode | tee "$EVIDENCE_DIR/once_inode_before.json"

"$SCRIPT_DIR/trigger_cpu.sh" --workers "${CPU_WORKERS:-4}" --duration "${CPU_DURATION:-60}" &
CPU_PID=$!
sleep 5
run_cargo_once cpu | tee "$EVIDENCE_DIR/once_cpu_during.json"
wait_for_pid "$CPU_PID"

python3 "$SCRIPT_DIR/trigger_memory_heavy.py" --gb "${MEMORY_GB:-8}" --duration "${MEMORY_DURATION:-60}" --step-mb "${MEMORY_STEP_MB:-256}" &
MEM_PID=$!
sleep 8
run_cargo_once memory | tee "$EVIDENCE_DIR/once_memory_during.json"
wait_for_pid "$MEM_PID"

"$SCRIPT_DIR/trigger_disk_full.sh" --mb "${DISK_MB:-1500}"
run_cargo_once disk | tee "$EVIDENCE_DIR/once_disk_after_fill.json"

"$SCRIPT_DIR/trigger_inode_exhaustion.sh" --count "${INODE_COUNT:-3500}"
run_cargo_once inode | tee "$EVIDENCE_DIR/once_inode_after_fill.json"

"$SCRIPT_DIR/recover_disk_full.sh"
"$SCRIPT_DIR/recover_inode_exhaustion.sh"
run_cargo_once disk | tee "$EVIDENCE_DIR/once_disk_after_recover.json"
run_cargo_once inode | tee "$EVIDENCE_DIR/once_inode_after_recover.json"

cp -a "$LAB_ROOT/logs" "$EVIDENCE_DIR/logs"
echo "[$(date -Is)] Stage 3A evidence written to $EVIDENCE_DIR"
