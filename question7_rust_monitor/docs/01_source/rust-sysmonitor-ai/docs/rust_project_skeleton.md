# Rust sysmonitor 工程骨架说明

本文档记录第 2 阶段创建的 `rust-sysmonitor-ai` 工程骨架。当前阶段只提供可构建、可运行、可测试、可扩展的基础结构，不实现完整监控采集逻辑。

## 目录结构

- `src/main.rs`：程序入口，只负责初始化日志、解析 CLI、分发命令。
- `src/cli.rs`：基于 `clap` 的命令行定义。
- `src/error.rs`：统一错误类型 `MonitorError` 和 `Result<T>`。
- `src/config/`：配置结构体、TOML 加载和基础校验。
- `src/runtime/`：daemon 循环、信号处理、pid 文件接口、tick 调度接口。
- `src/collectors/`：collector trait 与 CPU、内存、磁盘、inode、进程、FD、僵尸进程、文件事件、网络、I/O 延迟、自定义 collector stub。
- `src/event/`：指标快照、系统事件、告警状态机。
- `src/ai/`：AI 分析、异常、趋势、根因、策略、解释模块骨架。
- `src/remediate/`：自动处置动作、allowlist、执行器、回滚模块骨架。
- `src/output/`：tracing 日志、JSON 输出、人类可读摘要输出。
- `config/`：默认运行配置、AI 策略配置、处置策略配置。
- `systemd/`：systemd service 示例。
- `tests/`：配置、CLI、事件状态机测试和示例事件 fixture。

## CLI 命令

当前二进制名称为 `rust-sysmonitor`，由 `Cargo.toml` 中的 `[[bin]]` 指定。

- `rust-sysmonitor run --config ./config/sysmonitor.toml`：启动 daemon skeleton，按 `runtime.tick_secs` 周期调用启用的 collector stub。
- `rust-sysmonitor check-config --config ./config/sysmonitor.toml`：加载并校验配置。
- `rust-sysmonitor once --collector cpu --config ./config/sysmonitor.toml`：调用指定 collector stub，并以 JSON 输出事件。
- `rust-sysmonitor explain --event ./tests/fixtures/high_cpu_event.json`：读取事件 JSON，输出 AI 解释 stub。
- `rust-sysmonitor remediate --event ./tests/fixtures/high_disk_event.json --dry-run`：读取事件 JSON，输出 dry-run 处置计划，不执行真实命令。

## 配置文件

默认配置位于 `config/sysmonitor.toml`，覆盖以下模块：

- `runtime`：pid 文件、日志文件、主循环 tick。
- `cpu`、`memory`、`fd`：启用开关、告警阈值、恢复阈值、采集周期。
- `disk`：启用开关、周期和 mount 阈值列表。
- `inode`、`process`、`network`、`iodelay`：启用开关和周期。
- `zombie`：启用开关、僵尸进程告警与恢复阈值、周期。
- `file_watch`：文件事件监听路径和事件类型。
- `ai`：AI 分析模式。
- `remediation`：处置模式、默认 dry-run、冷却时间。

`src/config/validate.rs` 已实现基础校验：

- `runtime.tick_secs` 必须大于 0。
- 所有 `period_secs` 必须大于 0。
- `alarm` 必须大于 `resume`。
- `disk.mounts` 不能为空。
- `disk.mounts[].path` 不能为空。
- `file_watch.paths[].path` 不能为空。

## Daemon Skeleton

`src/daemon.rs` 实现了最小 daemon 框架：

- 启动时打印 tick 周期和 pid 文件路径。
- 创建 pid 文件守卫，退出时自动删除 pid 文件。
- 根据配置加载启用的 collector stub。
- 每个 tick 调用 collector 的 `collect()`。
- 使用 `tracing` 输出事件摘要和 tick 事件数量。
- 支持 `SIGINT`、`SIGTERM` 退出。
- 支持 `SIGHUP` reload 标记，但 reload 实际加载逻辑留到后续阶段。

## Collector Trait

`src/collectors/mod.rs` 定义同步 trait：

```rust
pub trait Collector {
    fn name(&self) -> &'static str;
    fn collect(&mut self) -> Result<Vec<SystemEvent>>;
}
```

当前阶段每个 collector 只返回一条 `Info` 级别的 `collector_ready` 事件，用于验证模块边界、CLI 调度、daemon 循环和 JSON 输出。

后续阶段可在不改变 CLI 和 daemon 主流程的前提下，把 C 版 sysmonitor 的采集逻辑填入对应 collector。

## Event Model

事件模型位于 `src/event/`：

- `Severity`：`Info`、`Warning`、`Critical`。
- `MetricSnapshot`：指标名、值、单位、标签、时间戳。
- `SystemEvent`：事件 ID、来源、类型、严重级别、消息、指标、证据、时间戳。
- `ThresholdStateMachine`：基于 alarm/resume 双阈值实现 Normal 与 Alarmed 状态转换。

`tests/unit_event_state.rs` 覆盖了告警和恢复状态转换：

- Normal 且 `value >= alarm` 时进入 Alarmed，产生 `Alarm`。
- Alarmed 且 `value <= resume` 时回到 Normal，产生 `Recovery`。
- 其他情况保持状态不变。

## AI Stub

`src/ai/explanation.rs` 当前只做规则化占位输出：

- `diagnosis`：基于事件 source 和 event_type。
- `risk`：基于事件 severity。
- `confidence`：固定占位值。
- `evidence`：透传事件 evidence。
- `suggested_actions`：输出人工检查和保持 dry-run 的建议。

异常检测、趋势分析、根因分析、策略加载等模块已预留文件，后续阶段再补充真实逻辑。

## Remediation Stub

`src/remediate/executor.rs` 当前只生成 dry-run 处置计划：

- 不执行真实危险命令。
- `remediate` 命令如果不带 `--dry-run` 会返回错误。
- 后续真实自动处置必须经过 `allowlist` 校验。
- 回滚接口已预留在 `src/remediate/rollback.rs`。

## Systemd Service

示例文件位于 `systemd/rust-sysmonitor.service`：

```ini
ExecStart=/usr/local/bin/rust-sysmonitor run --config /etc/rust-sysmonitor/sysmonitor.toml
Restart=on-failure
User=root
StandardOutput=journal
StandardError=journal
```

后续安装时可执行：

```bash
sudo install -m 0755 target/release/rust-sysmonitor /usr/local/bin/rust-sysmonitor
sudo mkdir -p /etc/rust-sysmonitor
sudo install -m 0644 config/sysmonitor.toml /etc/rust-sysmonitor/sysmonitor.toml
sudo install -m 0644 systemd/rust-sysmonitor.service /etc/systemd/system/rust-sysmonitor.service
sudo systemctl daemon-reload
sudo systemctl enable --now rust-sysmonitor.service
```

使用 `User=root` 是为了后续复刻 C 版 sysmonitor 中需要读取系统状态、操作恢复命令或访问受限系统资源的功能。当前 skeleton 本身不强制 root。

## C 功能到 Rust 模块填充路径

| C 版功能 | Rust 目标模块 | 当前状态 | 后续填充方向 |
|---|---|---|---|
| CPU 监控 | `src/collectors/cpu.rs` | stub | 读取 `/proc/stat`，计算使用率，接入阈值状态机 |
| 内存监控 | `src/collectors/memory.rs` | stub | 读取 `/proc/meminfo`，实现窗口统计和阈值告警 |
| 磁盘空间监控 | `src/collectors/disk.rs` | stub | 使用 `statvfs` 或 Rust 封装读取 mount 使用率 |
| inode 监控 | `src/collectors/inode.rs` | stub | 读取文件系统 inode 使用情况 |
| 进程监控和恢复 | `src/collectors/process.rs`、`src/remediate/` | stub | 解析进程配置，检测缺失进程，生成恢复动作 |
| FD 监控 | `src/collectors/fd.rs` | stub | 读取 `/proc/sys/fs/file-nr` 或等效来源 |
| 僵尸进程监控 | `src/collectors/zombie.rs` | stub | 扫描 `/proc/<pid>/stat` 状态 |
| 文件变化监控 | `src/collectors/file_event.rs` | stub | 后续接入 inotify 或 notify crate |
| 网络事件监控 | `src/collectors/network.rs` | stub | 后续接入 netlink 或系统网络状态来源 |
| I/O 延迟监控 | `src/collectors/iodelay.rs` | stub | 后续确认 C 版输入来源后实现 |
| 自定义监控 | `src/collectors/custom.rs` | stub | 后续实现命令/脚本型检查，必须限制执行权限 |
| AI 分析 | `src/ai/` | stub | 在事件模型基础上实现规则、趋势、根因解释 |
| 自动处置 | `src/remediate/` | stub | dry-run 优先，真实执行必须 allowlist 和审计 |

## 当前未实现功能

- 未实现真实 CPU、内存、磁盘、inode、进程、FD、僵尸进程、文件事件、网络、I/O 延迟采集。
- 未实现 systemd 安装和服务运行验证。
- 未实现文件日志落盘，当前日志输出到终端。
- 未实现配置热 reload，只预留 SIGHUP 标记。
- 未实现真实 AI 异常检测、趋势分析和根因定位。
- 未实现真实处置命令执行和回滚。
- 未接入 C 版配置的完整兼容迁移逻辑。
