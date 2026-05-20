# Stage 3B Process / FD / Zombie Collectors

## 本阶段实现内容

Stage 3B 实现真实 Linux 进程类和系统风险监控：

- Process count：遍历 `/proc` 数字 PID 目录统计进程数。
- Thread count：读取 `/proc/<pid>/status` 的 `Threads` 字段统计系统线程总数。
- Process watch：基于配置中的 `process.watch` 在 `/proc/<pid>/cmdline` 中匹配关键进程。
- FD usage：读取 `/proc/sys/fs/file-nr` 计算系统 FD 使用率。
- FD top process：遍历 `/proc/<pid>/fd` 输出打开 FD 最多的 top N 进程。
- Zombie detection：读取 `/proc/<pid>/status`，识别 `State: Z` 的 zombie 进程。

这些 collector 已接入 `once` 命令、daemon `run` 循环和阈值状态机。单个 PID 读取失败、权限不足或进程瞬间退出只计入 skipped，不会导致 collector 或 daemon 崩溃。

## Process Collector

数据来源：

- `/proc`
- `/proc/<pid>/status`
- `/proc/<pid>/cmdline`

进程数统计方法：

- 遍历 `/proc` 下名称全为数字的目录。
- 对每个 PID 读取 `status` 并解析 `Name`、`State`、`PPid`、`Threads`。
- 读取 `cmdline`，将 `\0` 分隔内容转换为空格分隔字符串。
- 成功解析的 PID 数量即 `process.count`。

线程数统计方法：

- 累加每个 `ProcInfo.threads` 得到 `thread.count`。
- `Threads` 缺失时默认使用 `1`。
- 按 threads 降序输出 top N 线程最多进程到 evidence。

process.watch 关键进程监控：

- 配置项来自 `[[process.watch]]`。
- 当前阶段使用 Rust 直接遍历 `/proc/<pid>/cmdline`，不执行 `pgrep` 或 shell 命令。
- 任意进程 cmdline 包含 `match_cmdline` 即认为该 watch item 存活。
- 缺失时输出 `process_watch_down`。
- 从 down 恢复时输出 `process_watch_recovered`。
- 不执行 systemctl 或恢复命令，自动处置留到 Stage 4。

告警和恢复逻辑：

- `process.count >= process.process_count_alarm`：`process_count_high`。
- `process.count <= process.process_count_resume`：`process_count_recovered`。
- `thread.count >= process.thread_count_alarm`：`thread_count_high`。
- `thread.count <= process.thread_count_resume`：`thread_count_recovered`。
- 正常 tick 输出 `process_summary`。

once 验证命令：

```bash
cargo run -- once --collector process --config ./config/sysmonitor.toml
cargo run -- once --collector thread --config ./config/sysmonitor.toml
cargo run -- once --collector threads --config ./config/sysmonitor.toml
```

## FD Collector

数据来源：

- `/proc/sys/fs/file-nr`
- `/proc/<pid>/fd`
- `/proc/<pid>/status`
- `/proc/<pid>/cmdline`

`file-nr` 解析方法：

```text
allocated unused max
```

FD 使用率计算方法：

```text
used = if allocated >= unused { allocated - unused } else { allocated }
usage_percent = if max > 0 { used / max * 100.0 } else { 0.0 }
```

top N FD 进程：

- 遍历 `/proc` 数字 PID 目录。
- 统计 `/proc/<pid>/fd` 中可读取的目录项数量。
- 读取进程 name 和 cmdline 用于 evidence。
- 权限不足或进程退出时跳过该 PID，并增加 skipped count。

告警和恢复逻辑：

- `fd.usage >= fd.alarm`：`fd_usage_high`。
- `fd.usage <= fd.resume`：`fd_usage_recovered`。
- 正常 tick 输出 `fd_usage`。

once 验证命令：

```bash
cargo run -- once --collector fd --config ./config/sysmonitor.toml
```

## Zombie Collector

数据来源：

- `/proc`
- `/proc/<pid>/status`
- `/proc/<pid>/cmdline`

zombie 识别方法：

- 读取 `/proc/<pid>/status`。
- 解析 `Name`、`State`、`PPid`。
- 如果 `State` 字段以 `Z` 开头，例如 `Z (zombie)`，则识别为 zombie。

zombie evidence：

- 输出 `/proc scanned for zombie processes`。
- 输出 skipped PID 数量。
- 输出 top N zombie 列表，例如 `pid=123 ppid=100 name=zombie`。

告警和恢复逻辑：

- `zombie.count >= zombie.alarm`：`zombie_process_high`。
- `zombie.count <= zombie.resume`：`zombie_process_recovered`。
- 正常 tick 输出 `zombie_process_summary`。

once 验证命令：

```bash
cargo run -- once --collector zombie --config ./config/sysmonitor.toml
```

## 错误处理

- `PermissionDenied`：单 PID 跳过，增加 skipped count，collector 继续。
- `NotFound`：进程瞬间退出时单 PID 跳过，collector 继续。
- `/proc` 格式异常：单 PID 解析失败时跳过，collector 继续。
- `/proc/sys/fs/file-nr` 缺失或格式异常：FD collector 返回 `CollectorError`，daemon 记录错误并继续其他 collector。
- daemon 对每个 collector 独立调用，单个 collector 失败不影响整体循环。

## 当前限制

- 本阶段不执行自动恢复命令。
- `process_watch_down` 只产生事件，自动处置留到 Stage 4 remediation。
- 文件事件、网络事件、I/O 延迟、自定义监控留到 Stage 3C。
- 完整 AI 分析闭环留到 Stage 4。
- daemon 当前仍按 `runtime.tick_secs` 统一 tick，未按各 collector `period_secs` 独立调度。
