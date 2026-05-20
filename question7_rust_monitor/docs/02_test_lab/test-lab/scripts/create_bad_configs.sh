#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
LAB_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
CONFIG_DIR="$LAB_ROOT/configs"
LOG_DIR="$LAB_ROOT/logs"
LOG_FILE="$LOG_DIR/create_bad_configs.log"

mkdir -p "$CONFIG_DIR" "$LOG_DIR"
exec > >(tee -a "$LOG_FILE") 2>&1

echo "[$(date -Is)] creating bad configuration fixtures in $CONFIG_DIR"

cat > "$CONFIG_DIR/bad_alarm_resume.toml" <<'CONFIG'
[runtime]
tick_secs = 5

[cpu]
enabled = true
alarm = 50.0
resume = 60.0
period_secs = 10

[disk]
enabled = true
period_secs = 30

[[disk.mounts]]
path = "/"
alarm = 90.0
resume = 80.0
CONFIG

cat > "$CONFIG_DIR/bad_period.toml" <<'CONFIG'
[runtime]
tick_secs = 5

[cpu]
enabled = true
alarm = 80.0
resume = 60.0
period_secs = 0

[disk]
enabled = true
period_secs = 30

[[disk.mounts]]
path = "/"
alarm = 90.0
resume = 80.0
CONFIG

cat > "$CONFIG_DIR/missing_mount.toml" <<'CONFIG'
[runtime]
tick_secs = 5

[cpu]
enabled = true
alarm = 90.0
resume = 80.0
period_secs = 10

[disk]
enabled = true
period_secs = 5

[[disk.mounts]]
path = "/mnt/sysmonitor-missing-mount"
alarm = 60.0
resume = 45.0

[inode]
enabled = true
alarm = 60.0
resume = 45.0
period_secs = 5
CONFIG

cat > "$CONFIG_DIR/invalid_toml.toml" <<'CONFIG'
[runtime
tick_secs = "broken"
CONFIG

cat > "$CONFIG_DIR/permission_log.toml" <<'CONFIG'
[runtime]
pid_file = "/tmp/rust-sysmonitor-permission-test.pid"
log_file = "/root/sysmonitor/permission-test.log"
tick_secs = 5

[cpu]
enabled = true
alarm = 90.0
resume = 80.0
period_secs = 10

[disk]
enabled = true
period_secs = 30

[[disk.mounts]]
path = "/"
alarm = 90.0
resume = 80.0
CONFIG

ls -1 "$CONFIG_DIR"/bad_alarm_resume.toml \
  "$CONFIG_DIR"/bad_period.toml \
  "$CONFIG_DIR"/missing_mount.toml \
  "$CONFIG_DIR"/invalid_toml.toml \
  "$CONFIG_DIR"/permission_log.toml

