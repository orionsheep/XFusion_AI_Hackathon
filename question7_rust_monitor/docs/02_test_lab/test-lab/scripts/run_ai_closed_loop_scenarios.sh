#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
PROJECT_ROOT="$(cd -- "$LAB_ROOT/../rust-sysmonitor-ai" && pwd)"
FIXTURES="$LAB_ROOT/fixtures"
STAMP="$(date +%Y%m%d-%H%M%S)"
EVIDENCE_DIR="$LAB_ROOT/evidence/ai-closed-loop/$STAMP"
LOG_DIR="$LAB_ROOT/logs"
LOG_FILE="$LOG_DIR/ai_closed_loop_scenarios.log"
mkdir -p "$EVIDENCE_DIR" "$LOG_DIR"
exec > >(tee -a "$EVIDENCE_DIR/run.log" "$LOG_FILE") 2>&1

run_explain() {
  local name="$1"
  echo "[$(date -Is)] explain $name"
  (cd "$PROJECT_ROOT" && cargo run -- explain --event "$FIXTURES/$name") | tee "$EVIDENCE_DIR/explain_${name%.json}.json"
}

run_remediate() {
  local name="$1"
  echo "[$(date -Is)] remediate dry-run $name"
  (cd "$PROJECT_ROOT" && cargo run -- remediate --event "$FIXTURES/$name" --dry-run) | tee "$EVIDENCE_DIR/remediate_${name%.json}.json"
}

run_explain high_cpu_event.json
run_explain high_memory_event.json
run_explain process_down_event.json
run_remediate process_down_event.json
run_remediate high_disk_event.json

echo "Expected outputs must include diagnosis, risk, evidence, recommendation and dry-run remediation result."
echo "[$(date -Is)] AI closed-loop evidence written to $EVIDENCE_DIR"
