# Control Center Realtime Metrics Fix

## Root Cause

The 15 VM agents already upload collector events when `agent.upload_events=true`. CPU, memory, disk, FD, zombie, process, thread, inode, network and I/O delay collectors emit real `event.metrics[]` values on normal Info events as well as Warning/Critical events.

The N/A issue was mainly in the Controller/API/frontend path:

- Agent upload: working. Normal metric events are uploaded each tick.
- Controller storage: incomplete. `HostState` only tracked counts and risk, not the latest metric values.
- API output: incomplete. `/api/hosts` could not expose CPU/Memory/Disk/FD/Zombie values because `HostState.latest_metrics` did not exist.
- Frontend parsing: partial. The Control Center only derived host metrics from a limited recent events window, so hosts absent from that window displayed `N/A`.

The public 18080 process currently has no agents registered directly, so local `/api/hosts` can be empty. The Control Center falls back to the fixed 15 VM live proxy under `/api/control-center/live/*`.

## Backend Fix

`HostState` now includes:

```text
normalized_role
latest_metrics: Option<HostLatestMetrics>
```

`HostLatestMetrics` contains typed fields for:

```text
cpu_usage
memory_usage
memory_total_kb
memory_used_kb
disk_usage
disk_used_bytes
disk_total_bytes
fd_used
fd_usage
zombie_count
process_count
thread_count
iodelay_busy_percent
updated_at
raw_metrics
```

During `/api/events` ingestion, the Controller updates `HostState.latest_metrics` from `event.metrics[]`. Unknown metric names are still preserved in `raw_metrics`.

## Role Normalization

The Controller adds `normalized_role` without overwriting the raw `role`:

```text
controller -> control-plane
vm-web-* -> web
vm-app-* -> app
vm-db-* -> database
vm-cache-* -> cache
vm-queue-* -> queue
vm-ops-* -> ops
vm-edge-* -> edge
```

The frontend uses the same mapping and only falls back to `unknown` when neither role nor host id can identify the group.

## Live Proxy Enrichment

The public demo Control Center uses the 15 VM proxy when local 18080 has no direct agents:

```text
/api/control-center/live/hosts
/api/control-center/live/events
```

The live Controller at `192.168.150.10:8080` may still be running an older binary without `latest_metrics` in `/api/hosts`. To keep the public demo live without redeploying all agents, the 18080 proxy enriches live hosts by reading live events and merging the newest metrics into each host response.

This enrichment is fixed and auditable:

- It only talks to the fixed live Controller URL.
- It does not accept arbitrary target hosts or commands.
- It derives values from real collector events, not mock data.

## Frontend Fix

Host Table and Fleet Topology now read metrics in this order:

1. `host.latest_metrics`
2. Latest matching `events[].event.metrics[]`
3. `N/A` with tooltip `等待 Agent 上报最新指标`

No static CPU/Memory/Disk/FD/Zombie values are generated.

Agent display fallback:

- Real `agent_version` is shown when available.
- Online host with missing/unknown version shows `Agent online`.
- Offline host shows `Agent offline`.

## Events Per Minute

`events/min` is now calculated only from event timestamps:

```text
count(events where now - event.timestamp <= 60 seconds)
```

It no longer uses cumulative `host.event_count`, which caused abnormal values such as `115xxx`.

## Validation

Evidence path:

```text
final-evidence/07_control_center_realtime_fix/
```

Current live proxy validation:

```text
Total hosts: 15
CPU: 15/15
Memory: 15/15
Disk: 15/15
FD used: 15/15
FD usage: 15/15
Zombie: 15/15
Process: 15/15
Thread: 15/15
I/O delay: 15/15
```

Grouping:

```text
控制面: 1
WEB 节点: 2
应用层: 2
数据库: 2
缓存: 2
消息队列: 1
演练节点: 2
边缘节点: 3
未分类: 0
```

## Restart Requirement

The 18080 Controller must be restarted to serve the new proxy and static frontend bundle.

The 15 VM agents do not need redeployment for this fix because they already upload normal collector metric events. If the 15 VM Controller is upgraded later, restarting that Controller will make native `/api/hosts` expose `latest_metrics` directly without relying on the 18080 proxy enrichment.
