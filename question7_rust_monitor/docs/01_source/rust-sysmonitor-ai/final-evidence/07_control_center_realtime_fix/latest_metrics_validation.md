# Latest Metrics Validation

- Source: `/api/control-center/live/hosts` after proxy enrichment from live events
- Total hosts: 15
- Hosts with CPU: 15/15
- Hosts with Memory: 15/15
- Hosts with Disk: 15/15
- Hosts with FD used: 15/15
- Hosts with FD usage: 15/15
- Hosts with Zombie: 15/15
- Hosts with Process: 15/15
- Hosts with Thread: 15/15
- Hosts with I/O delay: 15/15

Remaining N/A reason:
- None for core CPU/Memory/Disk/FD/Zombie fields in the current live sample.

Notes:
- Values are derived from real collector metrics in Controller events, not static mock data.
- Local `/api/hosts` may be empty on this 18080 process when no agents register directly; the public Control Center falls back to `/api/control-center/live/*`, which proxies the 15 VM Controller and enriches hosts with latest metrics.
