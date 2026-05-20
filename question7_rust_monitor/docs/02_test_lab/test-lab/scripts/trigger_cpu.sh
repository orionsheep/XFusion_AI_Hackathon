#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
LOG_DIR="$LAB_ROOT/logs"
LOG_FILE="$LOG_DIR/cpu_stress.log"
WORKERS=4
DURATION=60
PIDS=()

mkdir -p "$LOG_DIR"
exec > >(tee -a "$LOG_FILE") 2>&1

cleanup() {
  if ((${#PIDS[@]} > 0)); then
    echo "[$(date -Is)] cleaning fallback yes processes: ${PIDS[*]}"
    kill "${PIDS[@]}" >/dev/null 2>&1 || true
    wait "${PIDS[@]}" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT INT TERM

while (($# > 0)); do
  case "$1" in
    --workers)
      WORKERS="${2:?missing value for --workers}"
      shift 2
      ;;
    --duration)
      DURATION="${2:?missing value for --duration}"
      shift 2
      ;;
    *)
      echo "unknown argument: $1" >&2
      exit 2
      ;;
  esac
done

if ! [[ "$WORKERS" =~ ^[0-9]+$ ]] || ((WORKERS < 1)); then
  echo "--workers must be a positive integer" >&2
  exit 2
fi
if ! [[ "$DURATION" =~ ^[0-9]+$ ]] || ((DURATION < 1)); then
  echo "--duration must be a positive integer" >&2
  exit 2
fi

echo "[$(date -Is)] CPU stress workers=$WORKERS duration=${DURATION}s"
if command -v stress-ng >/dev/null 2>&1; then
  stress-ng --cpu "$WORKERS" --timeout "${DURATION}s"
else
  echo "stress-ng not found; using yes > /dev/null fallback"
  for _ in $(seq 1 "$WORKERS"); do
    yes >/dev/null &
    PIDS+=("$!")
  done
  sleep "$DURATION"
fi
echo "[$(date -Is)] CPU stress finished"

