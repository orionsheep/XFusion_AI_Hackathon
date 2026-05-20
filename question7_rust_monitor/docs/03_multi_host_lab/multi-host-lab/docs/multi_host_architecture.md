# Multi Host Architecture

## 15 VM Fleet Control Layout

The lab models a 15 node VPS fleet on a single libvirt NAT network. The `controller` VM is the control plane. The other 14 VMs are managed nodes that later run `rust-sysmonitor-ai` agents and report health, metrics, alerts, and remediation candidates.

All traffic stays inside `sysmonitor-net`:

- Network: `192.168.150.0/24`
- Gateway: `192.168.150.1`
- Controller: `192.168.150.10`
- Managed nodes: `192.168.150.11` to `192.168.150.24`

## Controller Responsibilities

The controller is designed to manage 14 agent nodes:

- receive agent registration from all managed VMs
- track heartbeat and online/offline state
- aggregate status by role and service layer
- correlate alerts across multiple hosts
- run AI root cause analysis over fleet-level symptoms
- generate remediation dry-run plans before any automatic action
- expose dashboard and command views for the fleet

At the VM environment stage, the controller is only validated for SSH reachability and the ability to ping the other 14 nodes.

## Role Layers

| Layer | Nodes | Fleet Meaning |
| --- | --- | --- |
| Control | controller | Fleet command, dashboard, AI orchestration |
| Web | vm-web-1, vm-web-2 | Frontend/service ingress scale and repeated CPU scenarios |
| App | vm-app-1, vm-app-2 | API and worker split, including FD leak behavior |
| Database | vm-db-1, vm-db-2 | Primary/replica split, disk pressure, IO delay, replica fault scenarios |
| Cache | vm-cache-1, vm-cache-2 | Primary/replica memory and cache availability scenarios |
| Queue | vm-queue-1 | Queue or message broker node |
| Ops | vm-ops-1, vm-ops-2 | Chaos and operations fault injection nodes |
| Edge | vm-edge-1, vm-edge-2, vm-edge-3 | Extra fleet size and edge/offline scenarios |

## How This Demonstrates Control Of Many Hosts

The 15 node topology gives visible scale without consuming all host resources. The demo can show:

- one controller listing 14 managed agents
- role-group health summaries instead of a flat host list
- the same incident type happening on several web nodes
- DB/cache primary-replica relationships
- edge nodes going offline without taking down core service nodes
- concurrent abnormal states across app, DB, cache, ops, and edge layers
- AI analysis that summarizes a fleet incident instead of describing one process on one host
- remediation plans that target a role, service, or host allowlist

This layout is large enough to make multi-agent coordination visible while remaining small enough for repeatable local VM snapshots and evidence collection.
