# Stage 5.5: 15 VM Agent Fleet Deployment

## Deployment Target

Stage 5.5 deploys the Stage 5 Rust SysMonitor AI controller, dashboard, and agent fleet to the local 15 VM lab under `/home/xfusion/rust-sysmonitor-work/multi-host-lab`.

The deployment keeps the Stage 5 safety boundary:

- dry-run only for remediation.
- no external LLM calls.
- no Claude Agent SDK.
- no dangerous remote execute.
- no automatic kill, unknown file deletion, or network mutation.

## VM Inventory

| Host | IP | Role |
| --- | --- | --- |
| controller | 192.168.150.10 | control-plane |
| vm-web-1 | 192.168.150.11 | web |
| vm-web-2 | 192.168.150.12 | web |
| vm-app-1 | 192.168.150.13 | app-api |
| vm-app-2 | 192.168.150.14 | app-worker |
| vm-db-1 | 192.168.150.15 | database-primary |
| vm-db-2 | 192.168.150.16 | database-replica |
| vm-cache-1 | 192.168.150.17 | cache-primary |
| vm-cache-2 | 192.168.150.18 | cache-replica |
| vm-queue-1 | 192.168.150.19 | message-queue |
| vm-ops-1 | 192.168.150.20 | ops-chaos |
| vm-ops-2 | 192.168.150.21 | ops-network-io |
| vm-edge-1 | 192.168.150.22 | edge-node |
| vm-edge-2 | 192.168.150.23 | edge-node |
| vm-edge-3 | 192.168.150.24 | edge-node |

## Controller

The controller runs on `controller` at:

- API: `http://192.168.150.10:8080`
- Dashboard: `http://192.168.150.10:8080/dashboard`

The deployed controller config is `deployment/15vm/controller.toml` and binds to `0.0.0.0:8080`.

## Agent Deployment

The release binary was copied to every VM:

```text
/home/xfusion/rust-sysmonitor
```

Each VM received:

```text
/home/xfusion/agent.toml
/home/xfusion/config/sysmonitor.toml
```

Agent configs were generated under `deployment/15vm/agents/`. Per-host collector configs were generated under `deployment/15vm/sysmonitor/`.

`vm-ops-1` uses a safe custom check for the lightweight custom failure test:

```text
command = "/usr/bin/test"
args = ["!", "-e", "/tmp/sysmonitor-custom-fail"]
```

## Register, Heartbeat, and Event Upload

Each agent starts with:

```text
/home/xfusion/rust-sysmonitor agent run --config /home/xfusion/agent.toml
```

On startup the agent registers with the controller, then sends heartbeat requests every 5 seconds. Collector output is wrapped as an `EventEnvelope` and uploaded to `/api/events`. Warning and Critical events include a local AI-lite report generated on the agent.

## Deployment Result

The final deployment used the existing SSH key:

```text
/home/xfusion/rust-sysmonitor-work/multi-host-lab/keys/sysmon_vm_ed25519
```

All 15 VMs accepted the binary and config. The final agent startup pass succeeded on all 15 VMs.

There was one earlier failed startup attempt where the remote `pgrep` pattern matched the active SSH shell command and returned `rc=255`. The deployment log records that failed attempt. The final corrected method split stop and start into separate SSH calls and verified all 15 agent processes.

## Fleet Verification

Final controller API evidence:

```text
total_hosts=15
online_hosts=15
offline_hosts=0
events_collected=1000 in captured /api/events sample
incidents=2
```

The dashboard HTML and API outputs were collected under:

```text
evidence/stage5_5_15vm/
```

## Lightweight Event Verification

Safe events were triggered on the fleet:

- `vm-ops-1`: custom monitor failure with `/tmp/sysmonitor-custom-fail`.
- `vm-ops-1`: file create, modify, rename, and delete under `/tmp/sysmonitor-demo`.
- `vm-web-1`: short CPU activity using `timeout 15s yes > /dev/null`.

Observed results:

- Custom failure uploaded as `custom_monitor_failed` with attached AI-lite report.
- File events uploaded as `file_created`, `file_modified`, `file_renamed`, and `file_deleted`, with attached AI-lite reports.
- CPU activity uploaded CPU collector events; it did not exceed the high threshold during the light test.

The custom failure marker was removed after evidence collection:

```text
/tmp/sysmonitor-custom-fail
```

## Remediation Dry-Run

The controller remediation dry-run API was verified with a high disk fixture:

```text
POST /api/remediate/dry-run
```

Result:

- plan generated: `cleanup_test_disk_fill`
- `allowed=true`
- `dry_run=true`
- `executed=false`
- `would_execute=["rm -f /mnt/sysmonitor-disk-test/fill.bin"]`
- safety checks included in response

No command was executed.

## Optional systemd Units

Unit files were generated but not installed:

```text
deployment/systemd/rust-sysmonitor-controller.service
deployment/systemd/rust-sysmonitor-agent.service
```

The active Stage 5.5 deployment uses `setsid`/background processes for validation.

## Failed Nodes

No final failed nodes.

## Current Limits

- Controller storage is still in memory.
- Remote real execute remains disabled.
- Remediation is dry-run only.
- Stage 5.5 does not call external LLM APIs.
- Stage 5.5 does not use Claude Agent SDK.

## Next Stage

The fleet is ready for Stage 6: Claude Agent SDK FleetOps Agent for higher-level cross-host reasoning.
