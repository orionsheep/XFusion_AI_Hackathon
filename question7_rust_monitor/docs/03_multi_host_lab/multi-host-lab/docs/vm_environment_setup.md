# 15 Node VM Environment Setup

## Why Expand From 6 To 15 VMs

The earlier 6 node plan was enough to prove that `rust-sysmonitor-ai` can run in a small multi-host lab. It was not large enough to demonstrate a VPS or fleet control plane. The 15 node layout adds horizontal scale in web, app, database, cache, ops, and edge layers so the controller can show multi-agent registration, heartbeat, aggregation, incident correlation, and remediation dry-run behavior across many hosts.

This stage only prepares the VM environment: VM creation, SSH, inventory, network verification, base tools, role markers, and `base-ready` snapshots. It does not deploy the Rust agent and does not run pressure tests.

## Network

- libvirt network: `sysmonitor-net`
- bridge: `virbr150`
- CIDR: `192.168.150.0/24`
- gateway: `192.168.150.1`
- fixed VM range: `192.168.150.10` to `192.168.150.24`
- NAT only: no physical NIC is modified

## VM Roles

| VM | IP | Role | Purpose |
| --- | --- | --- | --- |
| controller | 192.168.150.10 | control-plane | Dashboard, AI orchestration, fleet aggregation |
| vm-web-1 | 192.168.150.11 | web | Web node and nginx scenario |
| vm-web-2 | 192.168.150.12 | web | Second web node for horizontal web scale |
| vm-app-1 | 192.168.150.13 | app-api | API service node |
| vm-app-2 | 192.168.150.14 | app-worker | Worker and FD leak scenario |
| vm-db-1 | 192.168.150.15 | database-primary | Primary DB, disk and IO delay scenario |
| vm-db-2 | 192.168.150.16 | database-replica | Replica DB and lag/exit scenario |
| vm-cache-1 | 192.168.150.17 | cache-primary | Redis primary and memory pressure scenario |
| vm-cache-2 | 192.168.150.18 | cache-replica | Redis replica |
| vm-queue-1 | 192.168.150.19 | message-queue | Queue node |
| vm-ops-1 | 192.168.150.20 | ops-chaos | FD, zombie, and file-event operations scenarios |
| vm-ops-2 | 192.168.150.21 | ops-network-io | Network and IO delay operations scenarios |
| vm-edge-1 | 192.168.150.22 | edge-node | Edge fleet scale node |
| vm-edge-2 | 192.168.150.23 | edge-node | Edge fleet scale node |
| vm-edge-3 | 192.168.150.24 | edge-node | Edge fleet scale node |

## Resource Allocation

Total planned resources:

- vCPU: 35
- memory: 87,040 MB, equal to 85 GiB
- virtual disk: 585 GB

The host has 128 GB class memory. The lab intentionally keeps VM memory below the full host capacity so at least 24 GB remains for the host OS, Rust builds, logs, screen recording, evidence collection, and later AI analysis. A memory-exhausted host would make VM results noisy and could interrupt the demo.

## Setup Flow

Host dependencies on Ubuntu 24.04:

```bash
sudo apt-get update
sudo apt-get install -y qemu-kvm libvirt-daemon-system libvirt-clients virtinst qemu-utils cloud-image-utils genisoimage
sudo systemctl enable --now libvirtd
sudo usermod -aG libvirt,kvm xfusion
```

The same dependency install can be run as:

```bash
multi-host-lab/scripts/install_host_vm_dependencies_ubuntu.sh
```

After changing groups, log out and log back in, or start a new shell with refreshed group membership.

Check current readiness at any point:

```bash
multi-host-lab/scripts/audit_15node_lab.sh
```

Validate static 15 node mappings before creating VMs:

```bash
multi-host-lab/scripts/validate_static_15node_plan.sh
```

Run the full ordered setup with stop-on-failure logging:

```bash
multi-host-lab/scripts/run_15node_setup.sh
```

Run from the project root:

```bash
cd /home/xfusion/rust-sysmonitor-work

multi-host-lab/scripts/check_host_for_vm.sh
multi-host-lab/scripts/create_lab_ssh_key.sh
multi-host-lab/scripts/create_sysmonitor_network.sh
multi-host-lab/scripts/prepare_cloud_image.sh
multi-host-lab/scripts/generate_cloud_init.sh
multi-host-lab/scripts/create_vm_disks.sh
multi-host-lab/scripts/create_vms_libvirt.sh
multi-host-lab/scripts/wait_for_vms_ssh.sh
multi-host-lab/scripts/verify_vm_network.sh
multi-host-lab/scripts/install_tools_to_vms.sh
multi-host-lab/scripts/mark_vm_roles.sh
multi-host-lab/scripts/create_base_snapshots.sh
```

The scripts are idempotent where possible. Existing VMs, disks, SSH keys, and snapshots are skipped instead of overwritten. If the original 6 VMs already exist, the missing 9 VMs are created without deleting the original nodes.

`prepare_cloud_image.sh` selects the Ubuntu cloud image architecture from the host: `amd64` on x86_64 hosts and `arm64` on aarch64 hosts.

The VM base image, qcow2 disks, seed ISO files, and external snapshot overlays are stored under `/var/lib/libvirt/images/sysmonitor-lab` so system libvirt can read and write them without relying on host home directory permissions. Inventory and cloud-init source files remain under `multi-host-lab`.

## Login Verification

The SSH key is:

```bash
multi-host-lab/keys/sysmon_vm_ed25519
```

Use the generated SSH config:

```bash
ssh -F multi-host-lab/inventory/ssh_config controller hostname
ssh -F multi-host-lab/inventory/ssh_config vm-edge-3 hostname
```

Full verification is handled by:

```bash
multi-host-lab/scripts/wait_for_vms_ssh.sh
multi-host-lab/scripts/verify_vm_network.sh
```

`verify_vm_network.sh` checks host-to-VM ping, host-to-VM SSH commands, and controller-to-other-14-node ping. It writes:

```bash
multi-host-lab/logs/verify_vm_network.log
```

## Snapshot Rollback

Create the base snapshots after network, SSH, base tools, and role markers are verified:

```bash
multi-host-lab/scripts/create_base_snapshots.sh
```

Rollback all 15 VMs to the base state:

```bash
multi-host-lab/scripts/revert_base_snapshots.sh
```

The rollback script expects a `base-ready` snapshot on each VM.
