# Stage 6 Scoring Alignment

## Stage 6 Positioning

Stage 6 is now scoped as:

```text
Final Scoring Alignment + Minimal Remote Task Dry-run Verification
```

It is not the main line for a complex distributed deployment platform. The competition story remains:

```text
Rust rewrite of sysmonitor
+ real Linux collectors
+ local AI-lite analysis and remediation dry-run
+ Controller/Dashboard/Agent Fleet
+ 15 VM verification
```

## What Is Kept

Stage 6 keeps the minimum control-plane capability needed to prove safe remote task handling:

- Remote Task data model.
- Safe dry-run task creation.
- Policy guard and allowlist-style checks.
- Audit log for every task decision.
- Dashboard sections for Permission Mode, Tasks, Deployment Templates, Deployments, and Audit Logs.
- Minimal remediation dry-run tasks:
  - `process_watch_down` -> dry-run restart demo worker service.
  - `custom_monitor_failed` -> dry-run remove `/tmp/sysmonitor-custom-fail`.
  - `disk_usage_high` -> dry-run remove `/mnt/sysmonitor-disk-test/fill.bin`.
- 15 VM Fleet dry-run validation.

## What Is Explicitly Not Mainline

The following code paths are treated as experimental future extensions:

- Docker Compose deployment planning.
- FastAPI + Celery + Redis + PostgreSQL deployment template.
- SSH executor backend.
- Deployment template API.
- Rollback stubs.
- Danger Mode.

They remain in the tree because they compile and are covered by tests, but the default configuration keeps real execution disabled:

```text
permission_mode = "safe"
allow_execute = false
dry_run_only = true
ssh_executor_enabled = false
ssh_executor.enabled = false
```

## Permission Modes

### Safe

Default mode. Only dry-run task decisions are accepted. Dangerous patterns are rejected even before execution. This is the competition demo mode.

### Ops

Future controlled deployment mode. It is implemented in policy tests for controlled paths and service prefixes, but is not used in the final scoring path.

### Danger

Future lab-only mode. It requires explicit `confirm_danger=true`. It is not enabled for final validation and should not be used in the competition demo.

## Minimal 15 VM Dry-run Evidence

Validated against `http://192.168.150.10:8080`:

- Fleet recovered to `total_hosts=15`, `online_hosts=15`.
- Created three Safe Mode dry-run tasks.
- Audit log recorded all task decisions with `permission_mode=safe`.
- Dangerous non-dry-run `rm -rf /` task was rejected.

Evidence files:

```text
evidence/stage6_remote_task_ssh_deployment/fleet_summary_before_minimal_dryrun.json
evidence/stage6_remote_task_ssh_deployment/tasks_after_minimal_dryrun.json
evidence/stage6_remote_task_ssh_deployment/audit_after_minimal_dryrun.json
evidence/stage6_remote_task_ssh_deployment/danger_rejection_response.json
```

## Final Competition Narrative

The project should be presented as:

1. Rust reimplementation of core sysmonitor capabilities.
2. Real Linux collectors for resources, processes, files, network, I/O, and custom checks.
3. Local AI-lite analysis with trend, root cause, suggestions, and remediation dry-run.
4. Multi-host Controller/Dashboard/Agent Fleet deployed on 15 VMs.
5. Safe remote task dry-run and audit trail for controlled remediation verification.

Complex distributed deployment automation is future work and should not distract from the scoring path.
