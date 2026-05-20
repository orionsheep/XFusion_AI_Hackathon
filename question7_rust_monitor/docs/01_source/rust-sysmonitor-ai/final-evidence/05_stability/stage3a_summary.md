# Stage 3A Summary

## 完成内容

Stage 3A 已把 CPU、Memory、Disk、Inode collector 从 Stage 2 stub 改为真实 Linux 监控实现：

- CPU：读取 `/proc/stat`，两次采样计算 CPU 使用率。
- Memory：读取 `/proc/meminfo`，计算内存使用率、滑动窗口平均值和 swap 使用率。
- Disk：调用 `statvfs` 计算配置挂载点磁盘空间使用率。
- Inode：调用 `statvfs` 计算配置挂载点 inode 使用率。
- 四个 collector 均接入 `once` 命令和 daemon `run` 循环。
- 四个 collector 均接入 `ThresholdStateMachine`，可产生告警和恢复事件。
- daemon 对单个 collector 错误只记录错误或 warning，不直接退出。

## 真实验收命令结果

### cargo fmt

命令：

```bash
cargo fmt
```

结果：通过，无错误输出。

### cargo fmt --check

命令：

```bash
cargo fmt --check
```

结果：通过，无错误输出。

### cargo build

命令：

```bash
cargo build
```

结果：

```text
Finished `dev` profile [unoptimized + debuginfo] target(s) in 0.02s
```

### cargo test

命令：

```bash
cargo test
```

结果摘要：

```text
src/lib.rs unit tests: 12 passed
tests/unit_cli.rs: 2 passed
tests/unit_config.rs: 6 passed
tests/unit_event_state.rs: 3 passed
Doc-tests rust_sysmonitor_ai: 0 failed
```

总计 23 个测试通过。

覆盖内容：

- CPU `/proc/stat` parser 和 usage 计算。
- Memory `/proc/meminfo` parser、memory usage、swap usage。
- Disk usage 纯计算。
- Inode usage 纯计算和 `total = 0` 分支。
- ThresholdStateMachine 的告警、恢复和保持状态。
- 配置校验中的阈值、周期、memory.window、disk.mounts。

### check-config

命令：

```bash
cargo run -- check-config --config ./config/sysmonitor.toml
```

结果摘要：

```text
INFO rust_sysmonitor: configuration is valid
```

说明：`config/sysmonitor.toml` 可反序列化并通过校验，包括新增的 `[inode] alarm/resume`。

### once cpu

命令：

```bash
cargo run -- once --collector cpu --config ./config/sysmonitor.toml
```

结果摘要：

```json
{
  "source": "cpu",
  "event_type": "cpu_usage",
  "message": "CPU usage is 2.11%",
  "metrics": [
    {
      "name": "cpu.usage",
      "value": 2.1105527638190953,
      "unit": "%"
    }
  ],
  "evidence": ["/proc/stat sampled"]
}
```

结论：CPU once 输出真实 `/proc/stat` 采样计算结果，不再是 stub。

### once memory

命令：

```bash
cargo run -- once --collector memory --config ./config/sysmonitor.toml
```

结果摘要：

```json
{
  "source": "memory",
  "event_type": "memory_usage",
  "message": "Memory usage is 5.29% and window average is 5.29%",
  "metrics": [
    {"name": "memory.usage", "value": 5.286284051543974, "unit": "%"},
    {"name": "memory.avg_usage", "value": 5.286284051543974, "unit": "%"},
    {"name": "memory.used_kb", "value": 6631168.0, "unit": "KB"},
    {"name": "memory.total_kb", "value": 125441008.0, "unit": "KB"},
    {"name": "memory.available_kb", "value": 118809840.0, "unit": "KB"},
    {"name": "swap.usage", "value": 0.0, "unit": "%"}
  ],
  "evidence": ["/proc/meminfo sampled"]
}
```

结论：Memory once 输出真实 `/proc/meminfo` 采样计算结果，不再是 stub。

### once disk

命令：

```bash
cargo run -- once --collector disk --config ./config/sysmonitor.toml
```

结果摘要：

```json
{
  "source": "disk",
  "event_type": "disk_usage",
  "message": "Disk usage for / is 12.35%",
  "metrics": [
    {"name": "disk.usage", "value": 12.347699534301219, "unit": "%", "labels": {"mount": "/"}},
    {"name": "disk.total_bytes", "value": 1967316500480.0, "unit": "bytes", "labels": {"mount": "/"}},
    {"name": "disk.used_bytes", "value": 242918330368.0, "unit": "bytes", "labels": {"mount": "/"}},
    {"name": "disk.available_bytes", "value": 1724398170112.0, "unit": "bytes", "labels": {"mount": "/"}}
  ],
  "evidence": ["statvfs sampled"]
}
```

结论：Disk once 输出真实 `statvfs` 采样计算结果，不再是 stub。

### once inode

命令：

```bash
cargo run -- once --collector inode --config ./config/sysmonitor.toml
```

结果摘要：

```json
{
  "source": "inode",
  "event_type": "inode_usage",
  "message": "Inode usage for / is 0.70%",
  "metrics": [
    {"name": "inode.usage", "value": 0.6963168828329475, "unit": "%", "labels": {"mount": "/"}},
    {"name": "inode.total", "value": 122068992.0, "unit": "count", "labels": {"mount": "/"}},
    {"name": "inode.used", "value": 849987.0, "unit": "count", "labels": {"mount": "/"}},
    {"name": "inode.free", "value": 121219005.0, "unit": "count", "labels": {"mount": "/"}}
  ],
  "evidence": ["statvfs sampled"]
}
```

结论：Inode once 输出真实 `statvfs` inode 采样计算结果，不再是 stub。

### daemon run

命令：

```bash
cargo run -- run --config ./config/sysmonitor.toml
```

结果摘要：

- daemon 正常启动，日志包含 `starting rust-sysmonitor daemon skeleton`。
- 每个 tick 输出 10 条事件，其中 CPU、Memory、Disk、Inode 为真实资源 JSON 事件。
- CPU 示例：`CPU usage is 7.76%`、`CPU usage is 8.45%`、`CPU usage is 8.30%`。
- Memory 示例：`Memory usage is 5.34% and window average is 5.34%`，后续 tick 更新滑动窗口平均值。
- Disk 示例：`Disk usage for / is 12.35%`。
- Inode 示例：`Inode usage for / is 0.70%`。
- 其他 Stage 2 collector 仍保持 stub，不影响 Stage 3A 验收。
- Ctrl+C 后输出 `shutdown signal received; daemon skeleton exiting`。
- 退出码为 0。
- `/tmp/rust-sysmonitor.pid` 已清理。

## 当前限制

- `process`、`fd`、`zombie`、`file_event`、`network`、`iodelay` 仍为 Stage 2 stub。
- AI explain 和 remediation dry-run 仍为 Stage 2 stub。
- daemon 当前按 `runtime.tick_secs` 统一 tick，尚未按每个 collector 的 `period_secs` 做独立调度。
- Stage 3B 可继续实现更多 collector 或增强运行时调度。
