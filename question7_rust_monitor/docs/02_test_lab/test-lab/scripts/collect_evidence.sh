#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
PROJECT_ROOT="$(cd -- "$LAB_ROOT/../rust-sysmonitor-ai" && pwd)"
STAMP="$(date +%Y%m%d-%H%M%S)"
OUT_DIR="$LAB_ROOT/evidence/collection-$STAMP"
ARCHIVE="$LAB_ROOT/evidence/sysmonitor-evidence-$STAMP.tar.gz"
LOG_DIR="$LAB_ROOT/logs"
LOG_FILE="$LOG_DIR/collect_evidence.log"
mkdir -p "$OUT_DIR" "$LOG_DIR"
exec > >(tee -a "$OUT_DIR/collect.log" "$LOG_FILE") 2>&1

capture() {
  local name="$1"
  shift
  echo "[$(date -Is)] collecting $name"
  if "$@" > "$OUT_DIR/$name" 2>&1; then
    echo "$name: ok"
  else
    local rc=$?
    echo "$name: command exited $rc; output retained"
    return 0
  fi
}

capture uname.txt uname -a
capture os-release.txt cat /etc/os-release
capture rustc-version.txt rustc --version
capture cargo-version.txt cargo --version
capture lscpu.txt lscpu
capture free-h.txt free -h
capture df-h.txt df -h
capture df-i.txt df -i
capture ip-addr.txt ip addr
capture ps-aux.txt ps aux
capture cargo-build.txt bash -lc "cd '$PROJECT_ROOT' && cargo build"
capture cargo-test.txt bash -lc "cd '$PROJECT_ROOT' && cargo test"
capture cargo-help.txt bash -lc "cd '$PROJECT_ROOT' && cargo run -- --help"

mkdir -p "$OUT_DIR/configs" "$OUT_DIR/logs" "$OUT_DIR/evidence_snapshot"
cp -a "$LAB_ROOT/configs/." "$OUT_DIR/configs/"
cp -a "$LAB_ROOT/logs/." "$OUT_DIR/logs/" 2>/dev/null || true
find "$LAB_ROOT/evidence" -type f ! -path "$OUT_DIR/*" ! -name "sysmonitor-evidence-*.tar.gz" -print0 | while IFS= read -r -d '' file; do
  rel="${file#$LAB_ROOT/evidence/}"
  mkdir -p "$OUT_DIR/evidence_snapshot/$(dirname "$rel")"
  cp "$file" "$OUT_DIR/evidence_snapshot/$rel"
done

tar -C "$LAB_ROOT/evidence" -czf "$ARCHIVE" "$(basename "$OUT_DIR")"
echo "archive: $ARCHIVE"
