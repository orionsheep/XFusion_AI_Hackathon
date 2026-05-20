# Resolved Blocker Note

The earlier blocker for host virtualization dependencies has been resolved.

The required commands are now installed on the host:

- `virsh`
- `virt-install`
- `qemu-img`
- `cloud-localds`, `genisoimage`, or `mkisofs`

The current login shell may still need a group refresh before direct libvirt access works. Until the session is refreshed, run libvirt-dependent lab commands through the `libvirt` group:

```bash
sg libvirt -c 'virsh list --all'
```

The 15 node lab has been created, verified over SSH, verified from the controller network path, snapshotted as `base-ready`, and archived with evidence. The latest evidence archive path is tracked in:

```bash
multi-host-lab/evidence/latest_vm_evidence_path.txt
```
