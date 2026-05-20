# Stage 3C Event, Network, I/O, and Custom Collectors

## 本阶段实现内容

Stage 3C 将以下 collector 从 stub 扩展为真实 Linux 监控实现：

- File Event：基于 notify/inotify 监听文件或目录的 create、modify、delete、rename。
- Network Event：读取 `/sys/class/net` 和 `/proc/net/dev`，输出接口状态与流量计数，并识别接口状态变化。
- I/O Delay：读取 `/proc/diskstats`，通过两次采样的 delta 计算 busy、ops/s、await 近似值。
- Custom Monitor：按配置安全执行 command + args，按返回码和超时生成事件。

这些 collector 已接入 `once` 命令和 daemon run 循环，Stage 3A/3B collector 保持可用。

## File Event collector

数据来源：

- `notify` crate，Linux 下使用 inotify 推荐后端。
- 配置来源为 `[file_watch]` 和 `[[file_watch.paths]]`。

支持事件：

- `file_created`
- `file_modified`
- `file_deleted`
- `file_renamed`
- `file_watch_ready`
- `file_watch_error`

`once --collector file_event` 不阻塞等待文件变化，只输出 watcher ready 和配置状态。daemon 模式中 collector 持有 notify watcher 和 mpsc 队列，`collect()` 非阻塞 drain 队列并转换为 `SystemEvent`。如果 watch path 不存在，会输出 `file_watch_error`，不会导致 daemon 退出。

验证命令：

```bash
cargo run -- once --collector file_event --config ./config/sysmonitor.toml
cargo run -- once --collector file --config ./config/sysmonitor.toml
```

## Network collector

数据来源：

- `/sys/class/net`
- `/sys/class/net/<iface>/operstate`
- `/proc/net/dev`

`network.watch_interfaces = []` 时监控所有非 `lo` 接口；配置非空时只监控指定接口。collector 内部保存上一轮接口状态，可产生：

- `network_interface_added`
- `network_interface_removed`
- `network_interface_down`
- `network_interface_up`
- `network_interface_summary`

验证命令：

```bash
cargo run -- once --collector network --config ./config/sysmonitor.toml
cargo run -- once --collector net --config ./config/sysmonitor.toml
```

## I/O Delay collector

数据来源：

- `/proc/diskstats`

计算方式：

- `delta_ops = delta(reads_completed + writes_completed)`
- `delta_io_ms = delta(io_ms)`
- `busy_percent = delta_io_ms / interval_ms * 100`
- `ops_per_sec = delta_ops / interval_seconds`
- `await_approx_ms = delta(read_ms + write_ms) / delta_ops`

默认跳过 `loop*`、`ram*`、`sr*` 设备；`iodelay.devices` 非空时只监控指定设备。每个设备独立维护 busy 阈值状态，输出 `iodelay_summary`、`iodelay_high`、`iodelay_recovered`。

当前方法是基于 diskstats delta 的轻量近似，不等同于完整 iostat 语义；它用于 sysmonitor 的早期风险发现和趋势观察。

验证命令：

```bash
cargo run -- once --collector iodelay --config ./config/sysmonitor.toml
cargo run -- once --collector io --config ./config/sysmonitor.toml
```

## Custom Monitor

配置通过 `[custom]` 和 `[[custom.items]]` 提供。执行要求：

- `command` 和 `args` 分离。
- 不通过 shell 执行。
- `command` 禁止包含 `;`、`&&`、`||`、`|`、反引号、`$(`、`>`、`<`。
- 支持 `timeout_secs`。
- stdout/stderr evidence 截断到 2KB，避免日志膨胀。

事件类型：

- `custom_monitor_ok`
- `custom_monitor_failed`
- `custom_monitor_timeout`
- `custom_monitor_recovered`

验证命令：

```bash
cargo run -- once --collector custom --config ./config/sysmonitor.toml
```

## 错误处理

- watcher 初始化失败或路径不存在会产生 `file_watch_error`，daemon 继续运行。
- 网络接口瞬时消失时跳过该接口或在下一轮生成变化事件。
- `/proc/net/dev` 或 `/proc/diskstats` 核心格式异常会返回 `CollectorError`，daemon 记录错误并继续其他 collector。
- custom 命令启动失败、返回码异常或超时只影响对应 custom item。
- 单个 collector 失败不会导致 daemon 整体退出。

## 当前限制

- 本阶段仍不实现完整 AI 分析闭环。
- remediation 自动执行留到 Stage 4。
- controller、dashboard、multi-agent 留到后续 Stage 5。
- Network IP 地址列表当前预留字段，Stage 3C 只输出接口名、operstate、rx/tx bytes。
