# Fleet Scenario Matrix

| ID | Scenario | Target Nodes | Expected Fleet Signal |
| --- | --- | --- | --- |
| 1 | 15 Agent registration | controller plus all 14 managed nodes | Controller shows all 15 hosts in inventory and 14 managed agents registered |
| 2 | 15 Agent heartbeat | all nodes | Heartbeats remain current and stale nodes are visible |
| 3 | 14 node status aggregation to controller | vm-web-1 through vm-edge-3 | Controller aggregates CPU, memory, disk, process, network, and service state by role |
| 4 | Multi web node CPU high load | vm-web-1, vm-web-2 | Fleet view groups repeated web-layer CPU pressure |
| 5 | DB primary disk full | vm-db-1 | Primary DB disk alert is highlighted as service-impacting |
| 6 | DB replica delay or service exit | vm-db-2 | Replica health degrades without marking primary unavailable |
| 7 | Cache primary memory high | vm-cache-1 | Cache primary memory pressure is separated from replica state |
| 8 | App worker FD leak | vm-app-2 | Worker FD count rises and is linked to app-worker role |
| 9 | Ops node zombie | vm-ops-1 | Zombie process alert is isolated to chaos/ops scope |
| 10 | Ops node network dummy down | vm-ops-2 | Network interface down event is detected without touching physical NICs |
| 11 | Edge node offline | vm-edge-1, vm-edge-2, or vm-edge-3 | Controller marks edge node offline and keeps core service roles healthy |
| 12 | 15 node bulk configuration delivery | all nodes | Controller reports per-node delivery success and failure |
| 13 | Controller restart then agent reconnect | controller plus all managed nodes | Agents reconnect and restore heartbeat state after controller restart |
| 14 | Multi-node simultaneous abnormal state | web, db, cache, ops, edge nodes | Fleet timeline shows concurrent incidents across layers |
| 15 | AI fleet root cause aggregation analysis | controller | AI groups symptoms and proposes likely root cause by role/service dependency |
| 16 | Remediation dry-run | selected abnormal nodes | Controller shows planned commands without executing changes |
| 17 | Allowlist auto-recovery for one service | one allowlisted service node | Only allowlisted service is recovered; non-allowlisted nodes remain dry-run only |
| 18 | 15 node stability test | all nodes | Long-running heartbeats and collectors stay stable across the whole fleet |

## Notes

This matrix is for later agent deployment and demo stages. The current VM stage prepares a clean baseline and `base-ready` snapshots so each scenario can start from the same known state.
