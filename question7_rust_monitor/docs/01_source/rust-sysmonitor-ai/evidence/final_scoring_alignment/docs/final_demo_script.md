# Final Demo Script

## 1. Show Rust SysMonitor Baseline

Run:

```bash
cargo fmt --check
cargo build
cargo test
```

Expected:

```text
all checks pass
```

## 2. Show Single-host Collectors

Run:

```bash
cargo run -- once --collector cpu --config ./config/sysmonitor.toml
cargo run -- once --collector memory --config ./config/sysmonitor.toml
cargo run -- once --collector disk --config ./config/sysmonitor.toml
cargo run -- once --collector process --config ./config/sysmonitor.toml
cargo run -- once --collector file_event --config ./config/sysmonitor.toml
cargo run -- once --collector network --config ./config/sysmonitor.toml
cargo run -- once --collector iodelay --config ./config/sysmonitor.toml
cargo run -- once --collector custom --config ./config/sysmonitor.toml
```

Point out that these are real Linux data sources, not stubs.

## 3. Show AI-lite Analysis

Run:

```bash
cargo run -- explain --event ./tests/fixtures/high_disk_event.json
cargo run -- remediate --event ./tests/fixtures/high_disk_event.json --dry-run
```

Point out:

- `risk_level`
- `diagnosis`
- `root_cause`
- `trend`
- `suggested_actions`
- `remediation_plan`
- `execution_result.executed=false`

## 4. Show 15 VM Fleet

Open:

```text
http://192.168.150.10:8080/dashboard
```

Or run:

```bash
curl http://192.168.150.10:8080/api/fleet/summary | jq .
curl http://192.168.150.10:8080/api/hosts | jq .
curl 'http://192.168.150.10:8080/api/events?limit=20' | jq .
curl http://192.168.150.10:8080/api/incidents | jq .
```

Expected:

```text
15 hosts visible
heartbeats present
events present
AI reports present on Warning/Critical events
```

## 5. Show Minimal Stage 6 Remote Task Dry-run

Run:

```bash
scripts/run_final_validation.sh --controller http://192.168.150.10:8080
```

Point out:

- Permission Mode is `safe`.
- `dry_run_only=true`.
- Three remediation dry-run tasks are accepted.
- Dangerous command is rejected.
- Audit log records both allowed and rejected decisions.

## 6. Closing

State clearly:

```text
Stage 6 is not presented as a full deployment platform.
Complex deployment templates are experimental future work.
The scoring path is sysmonitor rewrite + AI-lite loop + 15 VM Fleet + safe remote dry-run verification.
```
