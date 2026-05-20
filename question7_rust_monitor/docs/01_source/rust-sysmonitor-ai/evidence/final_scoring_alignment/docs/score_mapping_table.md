# Score Mapping Table

| Scoring Area | Project Evidence |
| --- | --- |
| Rust rewrite of sysmonitor | `src/collectors/`, `src/config/`, `src/event/`, CLI commands |
| CPU / Memory / Disk / Inode | Stage 3A collectors and `docs/stage3a_summary.md` |
| Process / Thread / FD / Zombie | Stage 3B collectors and `docs/stage3b_summary.md` |
| File / Network / I/O / Custom | Stage 3C collectors and `docs/stage3c_summary.md` |
| Real Linux data sources | `/proc`, `/sys`, notify/inotify, command execution without shell |
| AI anomaly detection | `src/ai/anomaly.rs`, fixtures, `docs/stage4_summary.md` |
| Trend and root cause | `src/ai/trend.rs`, `src/ai/root_cause.rs` |
| Explainability | `explain` command, `AiAnalysisReport` JSON |
| Remediation dry-run | `remediate --dry-run`, allowlist, safety checks |
| No external LLM dependency | Stage 4/5/6 docs; local AI-lite rules only |
| Controller / Dashboard | `src/controller/`, `/dashboard`, `docs/stage5_summary.md` |
| Agent Fleet | `src/agent/`, register, heartbeat, event upload |
| 15 VM verification | `docs/stage5_5_summary.md`, `evidence/stage5_5_15vm/` |
| Incident aggregation | `src/controller/incident.rs`, `/api/incidents` |
| Safe remote task control | `src/controller/task.rs`, `src/controller/policy.rs` |
| Audit log | `/api/audit`, `AuditLogEntry`, Stage 6 evidence |
| Dangerous command rejection | Stage 6 `danger_rejection_response.json` |
| Dashboard task/audit visibility | `src/controller/static/index.html`, `app.js` |
| Final validation | `scripts/run_final_validation.sh`, `evidence/final_validation/` |

## Stage 6 Scope Statement

Stage 6 is scored as final alignment and safe remote dry-run validation. Complex distributed deployment automation is explicitly marked as future work and should not be treated as the primary competition claim.
