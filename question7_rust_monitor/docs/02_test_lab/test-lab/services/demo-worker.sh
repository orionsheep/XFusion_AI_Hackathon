#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
mkdir -p "$LAB_ROOT/logs"

while true; do
  line="[$(date -Is)] demo-worker heartbeat pid=$$"
  echo "$line" >> /tmp/demo-worker.log
  echo "$line" >> "$LAB_ROOT/logs/demo-worker.log"
  sleep 5
done
