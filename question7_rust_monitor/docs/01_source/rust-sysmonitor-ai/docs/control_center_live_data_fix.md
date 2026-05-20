# Control Center Live Data Fix

## API Baseline

Before this fix, local port 18080 returned:

- `/api/fleet/summary`: local Controller summary with `total_hosts=0`.
- `/api/hosts`: empty list.
- `/api/events?limit=100`: empty `events`.
- `/api/incidents`: empty list.

The public Control Center therefore uses the existing fixed 15 VM live adapter:

```text
/api/control-center/live/fleet/summary
/api/control-center/live/hosts
/api/control-center/live/events?limit=100
/api/control-center/live/incidents
```

The live `/api/hosts` data currently contains 15 hosts, but many host records report:

```text
role = "unknown"
agent_version = "unknown"
```

The live `/api/events?limit=100` data contains real collector metrics in `event.metrics[]`, including:

```text
cpu.usage
memory.usage
memory.avg_usage
disk.usage
fd.used
fd.usage
zombie.count
process.count
thread.count
iodelay.busy_percent
iodelay.await_approx_ms
```

`ai_report` is usually absent on recent Info events, so the UI now displays `0` generated/reported AI reports until an AI report is generated manually.

## Fixes

### Role normalization

Added frontend helper:

```text
normalizeRole(role, hostId)
```

It prefers real `role`, then falls back to safe host ID pattern matching:

| Pattern | Normalized group |
|---|---|
| `controller` | 控制面 |
| `vm-web-*` | WEB 节点 |
| `vm-app-*` | 应用层 |
| `vm-db-*` | 数据库 |
| `vm-cache-*` | 缓存 |
| `vm-queue-*` | 消息队列 |
| `vm-ops-*` | 演练节点 |
| `vm-edge-*` | 边缘节点 |

This does not create fake hosts; it only classifies hosts already returned by the Controller API.

### Grouping

Added:

```text
groupHostsByRole(hosts)
```

The 15 VM live data validates as:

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

Evidence:

```text
final-evidence/07_control_center_fix/role_grouping_validation.md
```

### Realtime host metrics

Added:

```text
buildLatestMetricsByHost(events)
```

The backend now also maintains:

```text
HostState.latest_metrics
HostLatestMetrics.raw_metrics
```

Host Table and topology cards now use metrics in this order:

1. `host.latest_metrics`
2. latest real metrics from `events[].event.metrics[]`
3. `N/A` with tooltip `等待 Agent 上报最新指标`

The public 18080 Control Center falls back to `/api/control-center/live/*` when local `/api/hosts` is empty. The fixed live proxy enriches live host records by merging latest metrics from the live Controller events, so the public page can show current 15 VM values even if the remote Controller has not yet been restarted with the new `latest_metrics` schema.

Current live validation:

```text
CPU: 15/15
Memory: 15/15
Disk: 15/15
FD: 15/15
Zombie: 15/15
```

These values come from collector metrics, not mock data.

### events/min

Added:

```text
calculateEventsPerMinute(events)
```

It counts events whose timestamps fall within the last 60 seconds. It no longer uses cumulative `host.event_count`, which caused values such as `115xxx`.

If timestamps cannot be parsed, the UI displays `N/A`; if timestamps are valid but no events occurred in the last minute, it displays `0`.

### Agent display

If `agent_version` is meaningful, it is displayed. If it is `unknown` but the host is online, the Host Table displays:

```text
Agent online
```

Offline hosts display `Agent offline`.

## Verification

The frontend bundle contains:

```text
normalizeRole
groupHostsByRole
buildLatestMetricsByHost
calculateEventsPerMinute
```

The Rust tests assert these helpers and AI Chat UI strings are present in the served bundle.

Additional realtime evidence:

```text
final-evidence/07_control_center_realtime_fix/role_grouping_validation.md
final-evidence/07_control_center_realtime_fix/latest_metrics_validation.md
final-evidence/07_control_center_realtime_fix/events_per_minute_validation.md
```
