# Stage 3B Summary

## 完成内容

Stage 3B 已实现真实 Process、Thread、FD、Zombie 监控：

- `process` collector 遍历 `/proc` 输出真实 `process.count`、`thread.count` 和 top thread processes。
- `thread` / `threads` 已作为 `process` collector 别名接入。
- `process.watch` 根据 `match_cmdline` 检测关键进程是否存在，当前 demo worker 不存在时输出 `process_watch_down`。
- `fd` collector 读取 `/proc/sys/fs/file-nr`，并遍历 `/proc/<pid>/fd` 输出 top FD processes。
- `zombie` collector 遍历 `/proc/<pid>/status`，识别 `State: Z` zombie 进程。
- daemon `run` 可持续输出 Stage 3A + Stage 3B 真实事件。
- 单个 PID 读取失败、权限不足、进程瞬间退出只计入 skipped，不会导致 daemon 崩溃。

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
src/lib.rs unit tests: 28 passed
tests/unit_cli.rs: 2 passed
tests/unit_config.rs: 15 passed
tests/unit_event_state.rs: 7 passed
Doc-tests rust_sysmonitor_ai: 0 failed
```

总计 52 个测试通过。

测试覆盖：

- process status parser、cmdline `\0` 转换、numeric PID 判断。
- process/thread 统计和 top thread 排序。
- process.watch up/down 判断。
- file-nr parser、max=0 分支、非法输入。
- FD top process 排序。
- zombie status parser、State `Z` 判断、PPid/Name 解析。
- zombie top N 统计。
- process/thread/fd/zombie 阈值状态机。
- Stage 3B 配置校验。

### check-config

命令：

```bash
cargo run -- check-config --config ./config/sysmonitor.toml
```

结果摘要：

```text
INFO rust_sysmonitor: configuration is valid
```

### Stage 3A 回归 once 验证

CPU：

```text
cargo run -- once --collector cpu --config ./config/sysmonitor.toml
```

结果摘要：输出 `cpu_usage`，`message = "CPU usage is 8.18%"`，metrics 包含 `cpu.usage`，evidence 包含 `/proc/stat sampled`。

Memory：

```text
cargo run -- once --collector memory --config ./config/sysmonitor.toml
```

结果摘要：输出 `memory_usage`，`message = "Memory usage is 5.52% and window average is 5.52%"`，metrics 包含 `memory.usage`、`memory.avg_usage`、`memory.used_kb`、`memory.total_kb`、`memory.available_kb`、`swap.usage`。

Disk：

```text
cargo run -- once --collector disk --config ./config/sysmonitor.toml
```

结果摘要：输出 `disk_usage`，`message = "Disk usage for / is 12.35%"`，metrics 包含 `disk.usage`、`disk.total_bytes`、`disk.used_bytes`、`disk.available_bytes`，labels 包含 `mount = "/"`。

Inode：

```text
cargo run -- once --collector inode --config ./config/sysmonitor.toml
```

结果摘要：输出 `inode_usage`，`message = "Inode usage for / is 0.70%"`，metrics 包含 `inode.usage`、`inode.total`、`inode.used`、`inode.free`，labels 包含 `mount = "/"`。

### Stage 3B once 验证

Process：

```bash
cargo run -- once --collector process --config ./config/sysmonitor.toml
```

结果摘要：

```json
{
  "source": "process",
  "event_type": "process_summary",
  "message": "Process count is 577 and thread count is 1533",
  "metrics": [
    {"name": "process.count", "value": 577.0, "unit": "count"},
    {"name": "thread.count", "value": 1533.0, "unit": "count"},
    {"name": "process.skipped", "value": 1.0, "unit": "count"}
  ],
  "evidence": ["/proc scanned", "top thread process: ..."]
}
```

同次执行中，配置里的 demo worker 未运行，因此输出：

```json
{
  "event_type": "process_watch_down",
  "severity": "Critical",
  "message": "Watched process demo-worker is down"
}
```

Thread alias：

```bash
cargo run -- once --collector thread --config ./config/sysmonitor.toml
cargo run -- once --collector threads --config ./config/sysmonitor.toml
```

结果摘要：两个命令均成功，输出 `process_summary`，包含真实 `process.count` 和 `thread.count`。

FD：

```bash
cargo run -- once --collector fd --config ./config/sysmonitor.toml
```

结果摘要：

```json
{
  "source": "fd",
  "event_type": "fd_usage",
  "message": "System FD usage is 0.00% (10524/9223372036854775807)",
  "metrics": [
    {"name": "fd.used", "value": 10524.0, "unit": "count"},
    {"name": "fd.allocated", "value": 10524.0, "unit": "count"},
    {"name": "fd.unused", "value": 0.0, "unit": "count"},
    {"name": "fd.max", "value": 9.223372036854776e18, "unit": "count"},
    {"name": "fd.usage", "value": 1.1410143663237449e-13, "unit": "%"}
  ],
  "evidence": ["/proc/sys/fs/file-nr sampled", "top fd process: ..."]
}
```

Zombie：

```bash
cargo run -- once --collector zombie --config ./config/sysmonitor.toml
```

结果摘要：

```json
{
  "source": "zombie",
  "event_type": "zombie_process_summary",
  "message": "Zombie process count is 1",
  "metrics": [
    {"name": "zombie.count", "value": 1.0, "unit": "count"},
    {"name": "process.skipped", "value": 0.0, "unit": "count"}
  ],
  "evidence": [
    "/proc scanned for zombie processes",
    "zombie process: pid=427450 ppid=427258 name=firefox cmd=<empty>"
  ]
}
```

当前配置 `zombie.alarm = 1`，当前系统检测到 1 个 zombie，因此同次执行还输出 `zombie_process_high` 告警事件。

### daemon run

命令：

```bash
cargo run -- run --config ./config/sysmonitor.toml
```

结果摘要：

- daemon 正常启动，输出 `starting rust-sysmonitor daemon skeleton`。
- 持续 tick，输出真实 CPU、Memory、Disk、Inode、Process、FD、Zombie 事件。
- process tick 示例：`Process count is 581 and thread count is 1538`。
- fd tick 示例：`System FD usage is 0.00% (10549/9223372036854775807)`。
- zombie tick 示例：`Zombie process count is 1`，首次 tick 还输出 `zombie_process_high`。
- `process_watch_down` 在首次 tick 输出，后续保持 Alarmed 状态时不重复刷屏。
- Ctrl+C 后输出 `shutdown signal received; daemon skeleton exiting`。
- 退出码为 0。
- `/tmp/rust-sysmonitor.pid` 已清理。

## test-lab 说明

检测到 `/home/xfusion/rust-sysmonitor-work/test-lab` 已存在。本阶段按约束没有修改或执行 test-lab 中的破坏性场景脚本。后续可人工执行：

```bash
cd /home/xfusion/rust-sysmonitor-work/test-lab
./scripts/install_demo_service.sh
./scripts/trigger_process_down.sh --mode stop
python3 scripts/trigger_fd_leak.py --count 5000 --duration 60
./scripts/trigger_zombie.sh
```

Stage 3B 代码验收不依赖 test-lab。

## 当前限制

- 本阶段不执行自动恢复命令。
- `process_watch_down` 只产生事件，自动处置留到 Stage 4 remediation。
- 文件事件、网络事件、I/O 延迟、自定义监控留到 Stage 3C。
- 完整 AI 分析闭环留到 Stage 4。
