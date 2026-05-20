# Stage 5.5 Summary

## Local Baseline

Project path:

```text
/home/xfusion/rust-sysmonitor-work/rust-sysmonitor-ai
```

Results:

```text
git status: clean before Stage 5.5 generated deployment/evidence files
cargo fmt --check: passed
cargo build: passed
cargo test: passed, 122 tests
cargo build --release: passed
release binary: target/release/rust-sysmonitor
```

## VM and Network Verification

Direct `virsh list --all` hit a libvirt socket permission issue for the current shell. Running through the `libvirt` group succeeded:

```text
sg libvirt -c 'virsh list --all': 15 VMs running
sg libvirt -c 'virsh net-list --all': default and sysmonitor-net active
multi-host-lab/scripts/verify_vm_network.sh: verify_ok=true
SSH from host to all 15 VMs: passed
controller ping to other 14 VMs: passed
inventory/hosts.toml: 15 hosts
inventory/ssh_config: 15 hosts
```

## Controller

Controller VM port 8080 was available before startup, so the default controller port was used.

```text
controller command:
/home/xfusion/rust-sysmonitor controller run --config /home/xfusion/controller.toml

/health:
{"status":"ok"}

dashboard:
http://192.168.150.10:8080/dashboard
```

## Agent Deployment

Binary and config deployment:

```text
deploy_failures=0
binary deployed to /home/xfusion/rust-sysmonitor on 15 VMs
controller config deployed to /home/xfusion/controller.toml
agent config deployed to /home/xfusion/agent.toml on 15 VMs
collector config deployed to /home/xfusion/config/sysmonitor.toml on 15 VMs
```

Agent process startup:

```text
final method: split stop/start SSH commands with setsid -f
agent_start_ok: 15
agent_restart_missing_count=0
```

Earlier failed attempt:

```text
agent_start_command_failed rc=255 on 15 hosts
cause: remote pgrep pattern matched the current SSH shell command
resolution: split stop and start commands; avoid self-matching process pattern
```

## Fleet API Results

Final captured fleet summary:

```text
total_hosts=15
online_hosts=15
offline_hosts=0
warning_count=125
critical_count=17
latest_event_count=100
recent_incidents=2
```

Captured API files:

```text
evidence/stage5_5_15vm/fleet_summary.json
evidence/stage5_5_15vm/hosts.json
evidence/stage5_5_15vm/events.json
evidence/stage5_5_15vm/incidents.json
evidence/stage5_5_15vm/dashboard_index.html
```

## Lightweight Event Verification

Custom monitor failure on `vm-ops-1`:

```text
trigger: touch /tmp/sysmonitor-custom-fail
observed custom_monitor_failed events in captured trigger window: 2
AI-lite report attached: yes
cleanup: removed /tmp/sysmonitor-custom-fail after evidence capture
```

File event on `vm-ops-1`:

```text
trigger path: /tmp/sysmonitor-demo
observed file events after retrigger: 8
event types: file_created, file_modified, file_renamed, file_deleted
AI-lite report attached: yes
evidence file: evidence/stage5_5_15vm/file_event_evidence.json
```

CPU activity on `vm-web-1`:

```text
trigger: timeout 15s yes > /dev/null
observed CPU collector events in captured trigger window: 2
threshold result: light test did not trigger cpu_usage_high
```

## Remediation Dry-Run API

Request:

```text
POST http://192.168.150.10:8080/api/remediate/dry-run
payload: tests/fixtures/high_disk_event.json wrapped with host_id=vm-ops-1
```

Result:

```text
plan: cleanup_test_disk_fill
allowed=true
dry_run=true
executed=false
would_execute=["rm -f /mnt/sysmonitor-disk-test/fill.bin"]
safety_checks: present
```

No real remediation command was executed.

## Evidence Package Contents

Collected under:

```text
evidence/stage5_5_15vm/
```

Includes:

```text
fleet_summary.json
hosts.json
events.json
incidents.json
dashboard_index.html
dashboard.html
controller.log
agent_logs/*.log for 15 VMs
virsh_list_all.txt
virsh_net_list_all.txt
virsh_domifaddr/*.txt
hosts.toml
ssh_config
remediate_dry_run_high_disk.json
file_event_evidence.json
custom_fail_evidence.json
cpu_activity_evidence.json
```

## Security Boundary

```text
Controller allow_execute=false
Controller dry_run_only=true
Agent allow_remote_execute=false
Agent dry_run_only=true
No external LLM API was called
No Claude Agent SDK was used
No dangerous remediation was executed
No automatic kill, unknown rm, or network mutation was performed
```

## Stage 6 Readiness

Stage 5.5 is complete. The system can proceed to Stage 6: Claude Agent SDK FleetOps Agent.
