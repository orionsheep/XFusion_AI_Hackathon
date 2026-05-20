# 第 2 阶段总结

## 完成内容

- 在 `/home/xfusion/rust-sysmonitor-work/` 下创建了新的 Rust 工程 `rust-sysmonitor-ai`。
- 未在原 C 源码目录 `/home/xfusion/rust-sysmonitor-work/sysmonitor` 内创建 Rust 项目，也未修改 C 源码。
- 使用 `cargo add` 添加了指定依赖：`tokio`、`clap`、`serde`、`serde_json`、`toml`、`thiserror`、`anyhow`、`tracing`、`tracing-subscriber`、`nix`、`libc`、`signal-hook`。
- 创建了 `config/`、`systemd/`、`docs/`、`src/`、`tests/` 目录和要求的模块文件。
- `Cargo.toml` 中增加了 `[[bin]]`，使实际命令名为 `rust-sysmonitor`。
- 实现了 CLI、配置加载和校验、统一错误类型、tracing 日志初始化、事件模型、阈值状态机、collector trait、各 collector stub、daemon skeleton、AI explain stub、remediation dry-run stub。
- 创建了 `systemd/rust-sysmonitor.service`。
- 创建了测试文件 `tests/unit_config.rs`、`tests/unit_cli.rs`、`tests/unit_event_state.rs`，并增加了 `tests/fixtures/` 下的示例事件 JSON。

## 环境说明

开始执行第 2 阶段时，环境中缺少 `cargo`。已通过 rustup 在当前用户环境安装 Rust 工具链，并使用：

```bash
export PATH=/home/xfusion/.cargo/bin:$PATH
```

实际工具版本：

```text
cargo 1.95.0 (f2d3ce0bd 2026-03-21)
rustc 1.95.0 (59807616e 2026-04-14)
```

首次执行 `cargo fmt --check` 时发现 `rustfmt` 组件缺失，已执行 `rustup component add rustfmt` 安装组件。

## 真实命令结果

### cargo fmt

执行命令：

```bash
cargo fmt
```

结果：成功，命令无错误输出。

### cargo build

执行命令：

```bash
cargo build
```

首次构建失败，真实错误为：

```text
error[E0277]: the size for values of type `[SystemEvent]` cannot be known at compilation time
```

原因：`src/output/json.rs` 中 `print_json<T: Serialize>` 默认要求 `T: Sized`，但 `print_events_json` 传入了 `&[SystemEvent]` 切片。

修复：

```rust
pub fn print_json<T: Serialize + ?Sized>(value: &T) -> Result<()>
```

修复后再次执行 `cargo build`，结果：

```text
Finished `dev` profile [unoptimized + debuginfo] target(s) in 1.02s
```

### cargo test

执行命令：

```bash
cargo test
```

结果：

```text
tests/unit_cli.rs: 2 passed
tests/unit_config.rs: 2 passed
tests/unit_event_state.rs: 1 passed
Doc-tests rust_sysmonitor_ai: 0 passed, 0 failed
```

总计 5 个集成测试通过。

### cargo run -- --help

执行命令：

```bash
cargo run -- --help
```

结果摘要：

```text
Usage: rust-sysmonitor <COMMAND>

Commands:
  run
  check-config
  once
  explain
  remediate
  help
```

### check-config

执行命令：

```bash
cargo run -- check-config --config ./config/sysmonitor.toml
```

结果摘要：

```text
INFO rust_sysmonitor: configuration is valid
```

说明：默认配置可以被加载和校验。

### once --collector cpu

执行命令：

```bash
cargo run -- once --collector cpu --config ./config/sysmonitor.toml
```

结果摘要：

```json
{
  "source": "cpu",
  "event_type": "collector_ready",
  "severity": "Info",
  "message": "CPU collector skeleton is ready"
}
```

### once --collector memory

执行命令：

```bash
cargo run -- once --collector memory --config ./config/sysmonitor.toml
```

结果摘要：

```json
{
  "source": "memory",
  "event_type": "collector_ready",
  "severity": "Info",
  "message": "Memory collector skeleton is ready"
}
```

### once --collector disk

执行命令：

```bash
cargo run -- once --collector disk --config ./config/sysmonitor.toml
```

结果摘要：

```json
{
  "source": "disk",
  "event_type": "collector_ready",
  "severity": "Info",
  "message": "Disk collector skeleton is ready"
}
```

### explain

执行命令：

```bash
cargo run -- explain --event ./tests/fixtures/high_cpu_event.json
```

结果摘要：

```json
{
  "diagnosis": "cpu reported threshold_alarm",
  "risk": "Warning severity event requires operator review",
  "confidence": 0.6
}
```

### remediate --dry-run

执行命令：

```bash
cargo run -- remediate --event ./tests/fixtures/high_disk_event.json --dry-run
```

结果摘要：

```json
{
  "dry_run": true,
  "executed": false,
  "event_id": "fixture-high-disk",
  "message": "stage 2 only produces a dry-run remediation plan"
}
```

说明：当前阶段不会执行真实处置命令。

### daemon run 和 Ctrl+C 退出

执行命令：

```bash
cargo run -- run --config ./config/sysmonitor.toml
```

观察结果：

- daemon 正常启动，日志显示 `starting rust-sysmonitor daemon skeleton`。
- 按 `runtime.tick_secs = 5` 输出 tick。
- 每次 tick 调用启用的 collector stub，观察到 10 条事件：`cpu`、`memory`、`disk`、`inode`、`process`、`fd`、`zombie`、`file_event`、`network`、`custom`。
- `iodelay.enabled = false`，因此 daemon 未加载 iodelay collector。
- Ctrl+C 后输出 `shutdown signal received; daemon skeleton exiting`。
- 退出码为 0。
- `/tmp/rust-sysmonitor.pid` 已清理，未残留 pid 文件。

## 约束检查

- 生产代码未使用 `unwrap`、`expect`、`panic`。扫描命令只在测试文件中发现 `expect` 和 `panic`。
- 生产代码使用 `Result<T, MonitorError>` 返回错误。
- 日志使用 `tracing` 和 `tracing_subscriber`。
- 当前阶段没有实现完整监控逻辑，只实现 stub。
- 当前阶段没有创建完整 Rust collector 采集实现。
- 当前阶段没有修改原 C 源码。

## 当前遗留问题

- 文件日志路径 `runtime.log_file` 已在配置中保留，但当前日志只输出到终端。
- pid file 使用 `create_new` 最小实现，还不是跨平台或带 stale pid 检测的完整锁。
- SIGHUP reload 只记录 reload 标记，尚未重新加载配置。
- collector 周期字段已进入配置，但 daemon 当前统一按 `runtime.tick_secs` 调用所有启用 collector。
- AI 和 remediation 仍为 stub，后续真实自动处置必须实现 allowlist、审计日志和回滚策略。
- systemd service 文件已创建，但本阶段未安装到系统，也未执行 `systemctl` 验证。

## 下一阶段建议

优先按第 1 阶段 C 功能映射填充 collector：

1. CPU、内存、磁盘空间、inode：优先实现基础采集和双阈值告警。
2. FD、僵尸进程、进程监控：实现 `/proc` 解析和事件输出。
3. 文件事件和网络事件：确认依赖 crate 与权限模型后实现。
4. AI 和自动处置：先基于事件模型做规则解释，再接入 allowlist 限制下的 dry-run 和真实执行。
