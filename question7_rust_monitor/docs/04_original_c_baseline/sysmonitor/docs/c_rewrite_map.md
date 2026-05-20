# C 到 Rust 重构映射

## 1. 原 C 项目总体结构

入口文件是 `sysmonitor-1.3.2/src/sysmonitor.c`。`main()` 的启动顺序是：

1. `monitor_struct_init()` 初始化全局线程表和 worker task 队列。
2. `parse_args()` 只接受 `--daemon` 或 `--normal`。
3. `init_log()` 初始化日志。`--daemon` 使用 syslog；`--normal` 读取 `/etc/sysmonitor/w_log_conf`，默认写 `/var/log/sysmonitor.log`。
4. `monitor_var_init()` 绑定各监控项的 init 函数并设置默认周期。
5. `parse_config("/etc/sysconfig/sysmonitor", parse_line)` 读取主配置。
6. `sys_resources_item_init()` 和 `sys_event_item_init()` 根据主配置合并子功能开关。
7. `daemonize()` 获取 `/var/run/sysmonitor.pid` 文件锁；daemon 模式 fork，normal 模式不 fork 但仍写 pidfile。
8. `sig_setup()` 注册 `SIGINT`/`SIGTERM` 退出，`SIGUSR2` reload。
9. `monitor_thread_start()` 启动 worker 线程和所有启用的监控线程。
10. 主线程每 2 秒检查线程退出和 watchdog 状态。

日志输出：

- daemon 模式：`syslog()`，由 `/etc/rsyslog.d/sysmonitor.conf` 转到 `/var/log/sysmonitor.log`。
- normal 模式：直接写 `WRITE_LOG_PATH`，默认 `/var/log/sysmonitor.log`。
- 单进程 fd 监控另写 `/var/log/fd_monitor.log` 或 `FD_MONITOR_LOG_PATH`。

reload：

- systemd `ExecReload=/bin/kill -USR2 $MAINPID`。
- `reload_handler()` 将全部 `g_thread_item[i].reload` 置为 true，各线程下一轮自行重载对应配置。

并发与 OS 机制：

- 多线程：每个监控类一个 pthread，process parallel 项还会创建独立线程，自定义 periodic 另有 worker 线程。
- 信号：`SIGUSR2` reload，`SIGINT`/`SIGTERM` 退出，`SIGPIPE` 忽略。
- 子进程：进程恢复、自定义监控、CPU report command、脚本采集大量使用 `fork/exec`、`waitpid`。
- inotify：文件监控使用 `inotify_init1`/`inotify_add_watch`。
- netlink：ext3/ext4 文件系统错误使用 `NETLINK_FILESYSTEM`。
- 内核模块：signal、process fd、network 和 route 事件依赖 `sysmonitor.ko` 导出的 `/proc/sysmonitor`、`/proc/fdthreshold`、`/proc/fdenable`、`/sys/module/sysmonitor/parameters/*`。
- systemd：service 文件启动前执行内核模块安装脚本、配置去重脚本和时钟数据脚本；reload 发送 `SIGUSR2`。

## 2. 原始功能清单与 Rust 映射

| 功能编号 | 原功能名称 | 原 C 文件/函数 | 输入来源 | 输出结果 | 是否属于核心功能 | Rust 对应模块 | Rust 实现优先级 | 测试方法 |
|---|---|---|---|---|---|---|---|---|
| F01 | 关键进程监控与恢复 | `process.c / ps_monitor_start`, `check_task` | `/etc/sysmonitor/process/*`, `pgrep`, `systemctl`, 用户命令 | sysmonitor 日志、恢复命令、告警命令 | 是 | `collectors/process.rs`, `remediate/process.rs` | P0 | dummy service、退出进程、mock command 返回码 |
| F02 | ext3/ext4 文件系统错误监控 | `fsmonitor.c / fs_monitor_ext3_4` | `NETLINK_FILESYSTEM`, `/proc/mounts` | sysmonitor 日志 | 是 | `collectors/filesystem.rs` | P1 | 静态解析和可选内核能力测试；无 netlink 时降级 |
| F03 | 磁盘空间监控 | `disk.c / disk_monitor_start`, `disk_runqueue` | `/etc/sysmonitor/disk`, `df` | 告警/恢复日志 | 是 | `collectors/disk.rs` | P0 | 小 loopback 或 tmpfs/fallocate；也可 mock statvfs |
| F04 | inode 使用率监控 | `disk.c / inode_monitor_start`, `inode_runqueue` | `/etc/sysmonitor/inode`, `df -i` | 告警/恢复日志 | 是 | `collectors/inode.rs` | P0 | loopback 小 inode 文件系统或 mock statvfs |
| F05 | 文件新增/删除监控 | `filemonitor.c / file_monitor_start` | `/etc/sysmonitor/file`, `/etc/sysmonitor/file.d/*`, inotify | 文件事件日志 | 是 | `collectors/file_event.rs` | P0 | 临时目录 touch/rm，mask 0x100/0x200 |
| F06 | CPU 使用率监控 | `sys_resources.c / monitor_cpu` | `/proc/stat`, `/etc/sysmonitor/cpu` | CPU 告警/恢复日志、`REPORT_COMMAND` | 是 | `collectors/cpu.rs` | P0 | stress-ng/yes，mock `/proc/stat` |
| F07 | 内存使用率监控 | `sys_resources.c / monitor_memory` | `/proc/meminfo`, `/proc/sysrq-trigger` | 内存告警/恢复日志、meminfo dump | 是 | `collectors/memory.rs` | P0 | memory stress，mock meminfo |
| F08 | 进程数/线程数监控 | `sys_resources.c / monitor_pscnt` | `/proc`, `/proc/sys/kernel/pid_max`, `/proc/sys/kernel/threads-max` | 告警/恢复、TOP 线程进程、fd/meminfo dump | 是 | `collectors/process_count.rs` | P0 | fork/thread stress，mock procfs |
| F09 | 系统 fd 总数监控 | `sys_resources.c / monitor_sysfd` | `/proc/sys/fs/file-nr`, `/proc/*/fd` | fd 告警/恢复、TOP fd 进程 | 是 | `collectors/fd_system.rs` | P0 | 打开大量 fd，mock file-nr |
| F10 | 单进程 fd 事件监控 | `sys_event.c / handle_fdstat_msg`, `module/fdstat.c` | 内核 notifier, `/proc/sysmonitor`, `/proc/fdthreshold` | sysmonitor 日志和 `fd_monitor.log` | 是，需降级 | `collectors/fd_process.rs` | P1 | 无内核模块时用 `/proc/*/fd` 周期扫描替代 |
| F11 | 信号监控 | `sys_event.c / handle_signo_msg`, `module/signo_catch.c` | kprobe `do_send_sig_info`, `/proc/sysmonitor`, `signal` 配置 | 信号事件日志 | 是，需降级 | `collectors/signal.rs` | P2 | eBPF/audit 替代方案；内核模块能力测试 |
| F12 | 网卡/IP/路由事件监控 | `sys_event.c / handle_net_msg`, `module/monitor_netdev.c` | 内核 notifier, `/proc/sysmonitor`, `network` 配置 | network/route 日志 | 是 | `collectors/network.rs` | P1 | `ip link`, `ip addr`, `ip route`; netlink route socket 替代 |
| F13 | 自定义 daemon 监控 | `custom.c / custom_daemon_monitor_start` | `/etc/sysmonitor.d/*`, `EXECSTART`, env file | 子进程、异常退出日志 | 是 | `runtime/custom_daemon.rs` | P1 | dummy daemon 退出重启 |
| F14 | 自定义 periodic 监控 | `custom.c / custom_periodic_monitor_start`, `worker_routine` | `/etc/sysmonitor.d/*` | 子进程、超时日志 | 是 | `runtime/custom_periodic.rs` | P1 | sleep/exit 脚本，超时测试 |
| F15 | 本地磁盘 IO 延迟监控 | `disk.c / io_delay_monitor_start` | `/proc/diskstats`, `get_local_disk.sh`, `iodelay` | IO 延迟告警/恢复日志 | 默认关 | `collectors/iodelay.rs` | P2 | loop device 或 mock diskstats |
| F16 | 僵尸进程数量监控 | `zombie.c / zombie_monitor_start` | `ps -A ...`, `getzombieparent.py`, `zombie` 配置 | 僵尸数量告警/恢复日志 | 默认关 | `collectors/zombie.rs` | P2 | 创建 zombie fixture 或 mock ps 输出 |
| F17 | 内部线程 watchdog | `monitor_thread.c / check_thread_status` | 线程 feed count、主循环 2 秒 tick | `systemctl restart sysmonitor` | 是 | `runtime/watchdog.rs` | P1 | mock collector hang |
| F18 | 日志输出 | `sysmonitor.c / log_printf`, `sys_event.c / fd_log_printf` | 配置、rsyslog | `/var/log/sysmonitor.log`, `/var/log/fd_monitor.log` | 是 | `output/logging.rs` | P0 | golden log format 测试 |

## 3. Rust 模块规划

后续 Rust 项目可按以下结构规划；本阶段未创建 Rust 项目。

```text
src/
  collectors/
    cpu.rs
    memory.rs
    disk.rs
    inode.rs
    process_count.rs
    fd_system.rs
    fd_process.rs
    file_event.rs
    filesystem.rs
    network.rs
    signal.rs
    iodelay.rs
    zombie.rs
  config/
    model.rs
    parser.rs
    legacy.rs
  runtime/
    daemon.rs
    scheduler.rs
    watchdog.rs
    signals.rs
    pidfile.rs
    custom_daemon.rs
    custom_periodic.rs
  event/
    types.rs
    state.rs
    bus.rs
  output/
    logging.rs
    syslog.rs
    rotation.rs
  remediate/
    command.rs
    process.rs
  procfs/
    stat.rs
    meminfo.rs
    fd.rs
  error.rs
```

模块职责：

- `collectors/*`：只负责采集、阈值判断和生成事件，不直接执行恢复动作。
- `config/*`：兼容 C 版配置语法，同时提供结构化模型；保留旧字段名和默认值。
- `runtime/*`：启动模式、调度、reload、pidfile、线程/任务监督。
- `event/*`：统一告警/恢复/状态事件，解决 C 版日志字符串耦合问题。
- `output/*`：syslog、文件日志、fd 日志、格式兼容和结构化输出。
- `remediate/*`：命令执行、超时、用户切换、恢复策略。
- `procfs/*`：隔离 `/proc` 解析，方便 mock 测试。

## 4. 行为基线

| 行为 | C 版基线 |
|---|---|
| 启动方式 | `/usr/bin/sysmonitor --daemon` 或 `/usr/bin/sysmonitor --normal`；systemd 使用 `--daemon` |
| 停止方式 | systemd stop 后进程收到 `SIGTERM`；进程会删除 `/var/run/sysmonitor.pid` 和 heartbeat socket |
| reload 方式 | `kill -USR2 $MAINPID`；所有线程下一轮重载配置 |
| 主配置路径 | `/etc/sysconfig/sysmonitor` |
| 功能配置路径 | `/etc/sysmonitor/*`, `/etc/sysmonitor/process/*`, `/etc/sysmonitor/file.d/*`, `/etc/sysmonitor.d/*` |
| 日志路径 | daemon 走 syslog/rsyslog 到 `/var/log/sysmonitor.log`；normal 直接写 `WRITE_LOG_PATH` |
| fd 监控日志 | `/var/log/fd_monitor.log`，512 KiB 后 rename `.old` |
| pidfile | `/var/run/sysmonitor.pid`，使用 `flock` 防并发 |
| 主循环周期 | `SYSMONITOR_PERIOD=2` 秒 |
| process 默认周期 | 3 秒 |
| disk/inode 默认周期 | 60 秒 |
| cpu 默认周期 | monitor 60 秒，stat 300 秒 |
| memory 默认周期 | 60 秒，3 次采样平均 |
| sys fd 默认周期 | 600 秒 |
| iodelay 周期 | 主配置默认 5 秒采样，60 组统计 |
| zombie 默认周期 | 代码默认 60 秒，默认配置文件为 600 秒 |
| 告警阈值 | CPU/Mem/Disk/Inode 默认 90；系统 fd 80；process count 1600 或 ratio 90；zombie 500 |
| 恢复阈值 | CPU/Mem/Disk/Inode 默认 80；系统 fd 70；process count 1500 或 ratio 80；zombie 400 |
| 异常恢复 | 关键进程执行 `RECOVER_COMMAND`；超时后执行 `STOP_COMMAND`；失败 3 次后拉长重试周期 |
| 失败处理 | 配置非法通常记录日志并跳过该功能；部分功能使用默认值；线程退出由主循环尝试重建 |

告警日志格式基线：

- daemon 模式由 rsyslog 模板输出为：`TIMESTAMP|severity|msg`，模板来自 `conf/rsyslog.d/sysmonitor.conf`。
- normal 模式由 `log_for_normal()` 输出为：`[UTC yyyy-mm-dd:hh:mm:ss]sysmonitor[pid]: message` 或 `[LOC ...]...`。
- 典型告警文本来自源码和用户指南，例如：
  - `report disk alarm, /var/log used:90% alarm:90%`
  - `CPU usage alarm: 91.3%`
  - `memory usage alarm: 90.0%`
  - `process count alarm:1657`
  - `sys fd count alarm: 259296`
  - `Subfile "name" under "/path" was added.`
  - `zombie process count alarm: 600`

## 5. 后续 Rust 重构风险点与改进方向

| C 代码风险点 | 例子 | Rust 改进方向 |
|---|---|---|
| 全局可变状态多 | `g_thread_item`, `g_system_monitor_info`, `g_task_queue` | 用集中 runtime state、Arc/Mutex 或 actor/channel，明确所有权 |
| 手动内存管理 | 多处 `malloc/free` 链表和动态数组 | 用 `Vec`, `HashMap`, RAII，减少泄漏和 use-after-free 风险 |
| 字符串缓冲区复杂 | 大量固定 buffer、`snprintf_s`, `memcpy_s` | 用 `String`, `PathBuf`, typed config，集中长度校验 |
| 命令执行风险 | process/custom/cpu report 使用 root 命令 | 命令白名单/参数化执行、超时、审计日志、最小权限 |
| 日志非结构化 | 告警恢复靠字符串 | 定义 `Event` 结构并提供兼容文本 formatter |
| 配置解析脆弱 | 只支持 `KEY="VALUE"`，重复项行为不一致 | legacy parser 保持兼容，内部转换为 typed config 并输出诊断 |
| 内核模块耦合 | signal/fd/network 依赖 `/proc/sysmonitor` | 优先用 netlink/procfs/eBPF/audit 等用户态替代；保留能力探测 |
| root/systemd 假设强 | 硬编码 `/etc`, `/var`, `systemctl` | Rust 支持 `--config`, `--foreground`, `--state-dir` 方便测试和非 root 运行 |
| reload 分散 | 每个线程自行读配置 | runtime 统一 reload 版本号，collector 原子替换配置 |
| Watchdog 行为激进 | 卡住后 `systemctl restart sysmonitor` | 先重启单 collector，必要时再升级到进程重启 |
