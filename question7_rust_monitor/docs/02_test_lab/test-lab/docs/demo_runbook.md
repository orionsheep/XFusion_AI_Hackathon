# rust-sysmonitor-ai demo runbook

本文档用于比赛现场演示。所有命令默认从 test-lab 目录执行：

```bash
cd /home/xfusion/rust-sysmonitor-work/test-lab
```

## 演示前准备

安装工具和隔离文件系统：

```bash
./scripts/install_tools_ubuntu.sh
./scripts/setup_loopfs.sh
```

确认 loopback 挂载：

```bash
df -h /mnt/sysmonitor-disk-test /mnt/sysmonitor-inode-test
df -i /mnt/sysmonitor-disk-test /mnt/sysmonitor-inode-test
```

## systemd 服务安装

```bash
./scripts/install_demo_service.sh
systemctl status rust-sysmonitor-demo-worker.service --no-pager
tail -f /tmp/demo-worker.log
```

## 启动 rust-sysmonitor

一次性采集：

```bash
cd /home/xfusion/rust-sysmonitor-work/rust-sysmonitor-ai
cargo run -- check-config --config ../test-lab/configs/sysmonitor-full-demo.toml
cargo run -- once --collector cpu --config ../test-lab/configs/sysmonitor-full-demo.toml
```

daemon 演示：

```bash
cargo run -- run --config ../test-lab/configs/sysmonitor-full-demo.toml
```

## 触发 CPU

```bash
cd /home/xfusion/rust-sysmonitor-work/test-lab
./scripts/trigger_cpu.sh --workers 8 --duration 120
```

采集：

```bash
cd /home/xfusion/rust-sysmonitor-work/rust-sysmonitor-ai
cargo run -- once --collector cpu --config ../test-lab/configs/sysmonitor-full-demo.toml
```

## 触发 Memory

默认 8GB，可按现场内存余量调整。不要直接运行 64GB 压测，除非现场确认。

```bash
cd /home/xfusion/rust-sysmonitor-work/test-lab
python3 scripts/trigger_memory_heavy.py --gb 16 --duration 120
```

## 触发 Disk

磁盘测试只写 loopback 挂载点：

```bash
./scripts/trigger_disk_full.sh --mb 1500
cd /home/xfusion/rust-sysmonitor-work/rust-sysmonitor-ai
cargo run -- once --collector disk --config ../test-lab/configs/sysmonitor-full-demo.toml
cd ../test-lab
./scripts/recover_disk_full.sh
```

## 触发 Inode

inode 测试只写 loopback 挂载点：

```bash
./scripts/trigger_inode_exhaustion.sh --count 3500
cd /home/xfusion/rust-sysmonitor-work/rust-sysmonitor-ai
cargo run -- once --collector inode --config ../test-lab/configs/sysmonitor-full-demo.toml
cd ../test-lab
./scripts/recover_inode_exhaustion.sh
```

## 触发 Process Down

```bash
cd /home/xfusion/rust-sysmonitor-work/test-lab
./scripts/trigger_process_down.sh --mode stop
cd /home/xfusion/rust-sysmonitor-work/rust-sysmonitor-ai
cargo run -- once --collector process --config ../test-lab/configs/sysmonitor-full-demo.toml
cd ../test-lab
./scripts/recover_demo_service.sh
```

## 触发 FD Leak

```bash
python3 scripts/trigger_fd_leak.py --count 5000 --duration 60
```

另一个终端采集：

```bash
cd /home/xfusion/rust-sysmonitor-work/rust-sysmonitor-ai
cargo run -- once --collector fd --config ../test-lab/configs/sysmonitor-full-demo.toml
```

## 触发 Zombie

```bash
cd /home/xfusion/rust-sysmonitor-work/test-lab
./scripts/build_zombie.sh
./scripts/trigger_zombie.sh
cd /home/xfusion/rust-sysmonitor-work/rust-sysmonitor-ai
cargo run -- once --collector zombie --config ../test-lab/configs/sysmonitor-full-demo.toml
```

清理：

```bash
pkill -f /home/xfusion/rust-sysmonitor-work/test-lab/scripts/zombie || true
```

## 触发 File Event

```bash
cd /home/xfusion/rust-sysmonitor-work/test-lab
./scripts/trigger_file_event.sh
```

## 触发 Network Event

该脚本只创建并删除 dummy 网卡 `xmon0`，不会修改真实网卡：

```bash
./scripts/trigger_network_dummy.sh
```

## 展示 AI explain

```bash
cd /home/xfusion/rust-sysmonitor-work/rust-sysmonitor-ai
cargo run -- explain --event ../test-lab/fixtures/high_cpu_event.json
cargo run -- explain --event ../test-lab/fixtures/high_memory_event.json
cargo run -- explain --event ../test-lab/fixtures/process_down_event.json
```

## 展示 remediation dry-run

```bash
cargo run -- remediate --event ../test-lab/fixtures/process_down_event.json --dry-run
cargo run -- remediate --event ../test-lab/fixtures/high_disk_event.json --dry-run
```

## 展示自动恢复 demo service

当前安全演示使用显式恢复脚本；未来 active remediation 必须受 allowlist 约束：

```bash
cd /home/xfusion/rust-sysmonitor-work/test-lab
./scripts/trigger_process_down.sh --mode stop
./scripts/recover_demo_service.sh
systemctl status rust-sysmonitor-demo-worker.service --no-pager
```

## 展示日志和 evidence

```bash
ls -lah logs
find evidence -maxdepth 3 -type f | sort
./scripts/collect_evidence.sh
ls -lah evidence/sysmonitor-evidence-*.tar.gz
```

## 分阶段全覆盖验证

等待对应 Rust collector 完成后运行：

```bash
./scripts/run_stage3a_scenarios.sh
./scripts/run_stage3b_scenarios.sh
./scripts/run_stage3c_scenarios.sh
./scripts/run_ai_closed_loop_scenarios.sh
./scripts/run_stability_30min.sh
```

## 清理环境

```bash
cd /home/xfusion/rust-sysmonitor-work/test-lab
./scripts/cleanup_all.sh
```

`cleanup_all.sh` 不删除 `evidence`，便于保留比赛证据。

