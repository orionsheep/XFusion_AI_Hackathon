#!/usr/bin/env bash
set -euo pipefail

LAB_DIR="/home/xfusion/rust-sysmonitor-work/multi-host-lab"
INVENTORY="${INVENTORY:-$LAB_DIR/inventory/hosts.toml}"
CONTROLLER_URL="${CONTROLLER_URL:-http://127.0.0.1:8080}"
OUT_DIR="${OUT_DIR:-/tmp/rust-sysmonitor-fleet-evidence}"
ARCHIVE="${ARCHIVE:-/tmp/rust-sysmonitor-fleet-evidence.tar.gz}"

rm -rf "$OUT_DIR"
mkdir -p "$OUT_DIR"

if [[ -f "$INVENTORY" ]]; then
  cp "$INVENTORY" "$OUT_DIR/hosts.toml"
else
  echo "inventory not found: $INVENTORY" > "$OUT_DIR/inventory_status.txt"
fi

for name_path in \
  health:/health \
  fleet_summary:/api/fleet/summary \
  hosts:/api/hosts \
  events:/api/events \
  incidents:/api/incidents \
  dashboard:/dashboard
do
  name="${name_path%%:*}"
  path="${name_path#*:}"
  curl -sS "$CONTROLLER_URL$path" > "$OUT_DIR/$name.txt" || true
done

tar -czf "$ARCHIVE" -C "$OUT_DIR" .
echo "evidence archive: $ARCHIVE"
