# Stage 5 Controller Dashboard Agent Fleet

## Implemented Scope

Stage 5 adds a Rust-native multi-host control plane around the collectors and AI-lite analysis completed in Stage 3A, Stage 3B, Stage 3C, and Stage 4.

- `agent run`: runs local collectors, sends registration, heartbeat, events, and optional AI reports to Controller.
- `controller run`: starts an Axum HTTP API and local Dashboard.
- `controller status`: validates controller config and prints configured endpoint information.
- `dashboard`: prints the configured Dashboard URL.
- In-memory host registry, recent event store, and incident list.
- Remediation dry-run API that reuses the Stage 4 allowlist planner and executor in dry-run mode only.
- VM deployment helper scripts for the 15-host lab.

Stage 5 does not call an external LLM, does not use Claude Agent SDK, and does not require internet access at runtime.

## Architecture

The system has three roles:

- Agent: runs on each Linux host, executes local collectors, performs local AI-lite analysis for Warning and Critical events, and reports to Controller.
- Controller: receives registration, heartbeat, event envelopes, and AI reports over HTTP, then maintains fleet state in memory.
- Dashboard: static HTML, CSS, and JavaScript served by the Controller. It polls local Controller APIs every few seconds.

The control plane is intentionally small for Stage 5. It uses in-memory state guarded by `parking_lot::RwLock`; persistent storage is reserved for later stages.

## Agent Registration

Agent startup builds an `AgentRegistration`:

- `host_id`
- `role`
- `hostname`
- `ip`
- `os`
- `arch`
- `agent_version`
- `started_at`
- `tags`

The Agent sends it to:

```bash
POST /api/agents/register
```

Controller stores or refreshes the host metadata while preserving existing counters.

## Heartbeat Flow

Each Agent periodically sends:

```bash
POST /api/agents/heartbeat
```

Heartbeat fields include host ID, uptime, collector count, status, and last event time. Controller uses `host_offline_after_secs` to mark stale hosts offline during API reads.

## Event Upload Flow

Agent reuses the existing collector factory and emits `EventEnvelope`:

- `host_id`
- `role`
- `timestamp`
- `event: SystemEvent`
- `ai_report: Option<AiAnalysisReport>`

Upload endpoint:

```bash
POST /api/events
```

If Controller is unreachable, the Agent keeps local monitoring running and queues envelopes in memory up to `offline_queue_limit`. Oldest envelopes are dropped when the queue is full.

## AI Report Upload Flow

For Warning and Critical events, Agent calls the Stage 4 local AI-lite pipeline:

- anomaly classifier
- trend analyzer
- root cause analyzer
- suggestion generator
- remediation planner
- explanation generator

If `upload_ai_reports = true`, the generated `AiAnalysisReport` is attached to the `EventEnvelope`.

## Incident Aggregation

Controller creates or updates incidents for High and Critical AI reports.

Rules:

- High or Critical events can create incidents.
- Same `event_type` within five minutes is merged.
- Multiple hosts with the same event type become a fleet incident.
- Incident status is `open`.
- Incident evidence includes host ID, event ID, severity, event evidence, and AI risk evidence.

This is a lightweight local rule engine. Stage 6 will add advanced FleetOps reasoning.

## Dashboard

Dashboard is available at:

```bash
GET /
GET /dashboard
```

It displays:

- Fleet Overview: total, online, offline, warning, critical, recent event count.
- Host Table: host ID, role, status, risk, heartbeat, event counters.
- Recent Events: time, host, event type, severity, risk, message.
- Incidents: incident ID, title, risk, affected hosts, status.

No npm, CDN, or internet resources are used.

## API List

```bash
GET  /health
POST /api/agents/register
POST /api/agents/heartbeat
POST /api/events
GET  /api/hosts
GET  /api/hosts/{host_id}
GET  /api/events?limit=100
GET  /api/incidents
GET  /api/fleet/summary
POST /api/remediate/dry-run
GET  /
GET  /dashboard
GET  /assets/app.js
GET  /assets/style.css
```

All API responses are JSON except Dashboard HTML/CSS/JS.

## Security Boundary

- Stage 5 only exposes remediation dry-run.
- Controller does not perform real remote execute.
- Agent has `allow_remote_execute = false` and `dry_run_only = true` by default.
- Stage 4 allowlist remains the policy authority for any remediation plan.
- No arbitrary `kill`, unknown `rm`, real network modification, or unknown service restart is allowed.
- Command execution is not performed by the Controller dry-run endpoint.
- No LLM, Claude API, OpenAI API, or Claude Agent SDK is called.

## 15 VM Deployment

Deployment helper scripts are under `scripts/`:

```bash
scripts/install_agent_to_vms.sh
scripts/start_controller.sh
scripts/start_agents_on_vms.sh
scripts/stop_agents_on_vms.sh
scripts/check_fleet_status.sh
scripts/collect_fleet_evidence.sh
```

They read:

```bash
/home/xfusion/rust-sysmonitor-work/multi-host-lab/inventory/hosts.toml
```

They use:

```bash
/home/xfusion/rust-sysmonitor-work/multi-host-lab/keys/sysmon_vm_ed25519
```

Scripts default to dry-run. Use `--execute` only after the VM lab is ready:

```bash
scripts/install_agent_to_vms.sh --execute
scripts/start_controller.sh --execute
scripts/start_agents_on_vms.sh --execute
scripts/check_fleet_status.sh
```

## Fleet Status

Local Controller status can be checked with:

```bash
cargo run -- controller status --config ./config/controller.toml
curl http://127.0.0.1:8080/health
curl http://127.0.0.1:8080/api/fleet/summary
curl http://127.0.0.1:8080/api/hosts
curl http://127.0.0.1:8080/api/events
curl http://127.0.0.1:8080/api/incidents
```

## Current Limits

- Event and incident storage is memory-only.
- Remote execute is not enabled.
- Controller does not push commands to Agents.
- Dashboard is intentionally lightweight and dependency-free.
- Claude Agent SDK FleetOps Agent is reserved for Stage 6.
