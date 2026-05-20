#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
LOG_DIR="$LAB_ROOT/logs"
LOG_FILE="$LOG_DIR/network_dummy.log"
IFACE="xmon0"
ADDR="10.123.45.1/24"

mkdir -p "$LOG_DIR"
exec > >(tee -a "$LOG_FILE") 2>&1

while (($# > 0)); do
  case "$1" in
    --iface)
      IFACE="${2:?missing value for --iface}"
      shift 2
      ;;
    *)
      echo "unknown argument: $1" >&2
      exit 2
      ;;
  esac
done

case "$IFACE" in
  xmon*|dummy*) ;;
  *)
    echo "refusing to operate on non-dummy test interface name: $IFACE" >&2
    exit 3
    ;;
esac

show_iface() {
  ip addr show "$IFACE" || true
}

echo "[$(date -Is)] dummy network event iface=$IFACE"
sudo ip link delete "$IFACE" >/dev/null 2>&1 || true
sudo ip link add "$IFACE" type dummy
show_iface
sudo ip addr add "$ADDR" dev "$IFACE"
show_iface
sudo ip link set "$IFACE" up
show_iface
sleep 2
sudo ip link set "$IFACE" down
show_iface
sleep 2
sudo ip addr del "$ADDR" dev "$IFACE" || true
show_iface
sudo ip link delete "$IFACE"
show_iface
echo "[$(date -Is)] dummy network event complete"

