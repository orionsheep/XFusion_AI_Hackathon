# Stage 3A 基础资源 Collector

## 本阶段实现内容

Stage 3A 将 Stage 2 的资源 collector stub 替换为真实 Linux 监控实现：

- CPU collector：读取 `/proc/stat`，计算 CPU 使用率。
- Memory collector：读取 `/proc/meminfo`，计算内存和 swap 使用率。
- Disk collector：调用 `statvfs`，计算配置挂载点的磁盘空间使用率。
- Inode collector：调用 `statvfs`，计算配置挂载点的 inode 使用率。

这些 collector 已接入：

- `once --collector cpu|memory|disk|inode`
- `run` daemon 循环
- `ThresholdStateMachine` 告警/恢复状态机
- JSON 事件输出

## CPU Collector

数据来源：`/proc/stat` 第一行 aggregate CPU 计数。

解析字段：

- `user`
- `nice`
- `system`
- `idle`
- `iowait`
- `irq`
- `softirq`
- `steal`

计算方法：

```text
idle_all = idle + iowait
non_idle = user + nice + system + irq + softirq + steal
total = idle_all + non_idle

total_delta = current.total - previous.total
idle_delta = current.idle - previous.idle
usage = (total_delta - idle_delta) / total_delta * 100.0
```

实现细节：

- 使用 `saturating_sub` 避免计数异常导致下溢。
- `total_delta == 0` 时返回 `0.0`。
- `once` 模式首次采样会间隔约 500ms 读取两次 `/proc/stat`。
- daemon 模式首次 collect 建立样本，后续 tick 使用上一轮样本计算差值。

告警和恢复逻辑：

- `Normal` 且 `usage >= cpu.alarm`：输出 `cpu_usage_high`，严重级别 `Warning`。
- `Alarmed` 且 `usage <= cpu.resume`：输出 `cpu_usage_recovered`，严重级别 `Info`。
- 其他情况：输出 `cpu_usage`，严重级别 `Info`。

once 验证命令：

```bash
cargo run -- once --collector cpu --config ./config/sysmonitor.toml
```

## Memory Collector

数据来源：`/proc/meminfo`。

解析字段：

- `MemTotal`
- `MemAvailable`
- `SwapTotal`
- `SwapFree`

计算方法：

```text
used_kb = MemTotal - MemAvailable
memory_usage = used_kb / MemTotal * 100.0

if SwapTotal > 0:
  swap_usage = (SwapTotal - SwapFree) / SwapTotal * 100.0
else:
  swap_usage = 0.0
```

滑动窗口：

- `memory.window` 控制 daemon 中最近 N 次 `memory_usage` 的平均窗口。
- `once` 模式只有一次采样，因此 `memory.avg_usage` 等于单次 `memory.usage`。
- daemon 模式使用窗口平均值判断告警和恢复。

告警和恢复逻辑：

- `Normal` 且 `avg_usage >= memory.alarm`：输出 `memory_usage_high`。
- `Alarmed` 且 `avg_usage <= memory.resume`：输出 `memory_usage_recovered`。
- 其他情况：输出 `memory_usage`。

once 验证命令：

```bash
cargo run -- once --collector memory --config ./config/sysmonitor.toml
```

## Disk Collector

数据来源：`statvfs`，挂载点来自 `config/sysmonitor.toml` 的 `[[disk.mounts]]`。

计算方法：

```text
fragment_size = f_frsize，如果 f_frsize 为 0 则使用 f_bsize
total = f_blocks * fragment_size
available = f_bavail * fragment_size
used = total - available
usage = used / total * 100.0
```

挂载点状态：

- 每个 mount path 独立维护一个 `ThresholdStateMachine`。
- 不同挂载点之间的告警状态互不影响。

告警和恢复逻辑：

- `Normal` 且 `usage >= mount.alarm`：输出 `disk_usage_high`。
- `Alarmed` 且 `usage <= mount.resume`：输出 `disk_usage_recovered`。
- 其他情况：输出 `disk_usage`。

once 验证命令：

```bash
cargo run -- once --collector disk --config ./config/sysmonitor.toml
```

## Inode Collector

数据来源：`statvfs`，挂载点当前复用 `[[disk.mounts]]`。

计算方法：

```text
total = f_files
free = f_ffree
used = total - free
usage = used / total * 100.0
```

特殊情况：

- `f_files == 0` 时输出 `inode_usage_unavailable` Info 事件，不 panic。

挂载点状态：

- 每个 mount path 独立维护一个 `ThresholdStateMachine`。
- 阈值来自 `[inode]` 中的 `alarm` 和 `resume`。

告警和恢复逻辑：

- `Normal` 且 `usage >= inode.alarm`：输出 `inode_usage_high`。
- `Alarmed` 且 `usage <= inode.resume`：输出 `inode_usage_recovered`。
- 其他情况：输出 `inode_usage`。

once 验证命令：

```bash
cargo run -- once --collector inode --config ./config/sysmonitor.toml
```

## 错误处理

- `/proc/stat` 读取或解析失败时，CPU collector 返回 `CollectorError` 或 `IoError`，daemon 记录错误并继续运行其他 collector。
- `/proc/meminfo` 读取或解析失败时，Memory collector 返回错误，daemon 不退出。
- `statvfs` 单个挂载点失败时，Disk/Inode collector 生成 Warning 事件并继续处理其他挂载点。
- 配置错误由 `check-config` 和 daemon 启动前的 `validate_config` 拦截。
- daemon 对每个 collector 独立调用，单个 collector 失败不会导致整体崩溃。

## 当前限制

- 尚未实现进程、FD、僵尸、文件事件、网络、I/O 延迟真实 collector。
- 尚未实现完整 AI 分析闭环。
- collector 独立 `period_secs` 已在配置中保留，但 daemon 当前仍按 `runtime.tick_secs` 统一 tick。
- 后续 Stage 3B 和 Stage 4 将继续补齐更多 collector、AI 分析和自动处置闭环。
