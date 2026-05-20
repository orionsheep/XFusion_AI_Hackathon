# C 版 sysmonitor 配置清单

依据：

- 默认配置：`sysmonitor-1.3.2/conf/*`
- 配置内容记录：`../baseline_logs/config_contents.txt`
- 用户指南：`docs/zh/sysmonitor_user_guide.md`
- 配置解析源码：`src/sysmonitor.c`, `src/process.c`, `src/disk.c`, `src/sys_resources.c`, `src/sys_event.c`, `src/custom.c`, `src/zombie.c`

## 主配置 `/etc/sysconfig/sysmonitor`

| 配置项名称 | 默认值 | 作用 | 影响的监控功能 | Rust 重构建议字段 | 是否必须支持 |
|---|---:|---|---|---|---|
| `PROCESS_MONITOR` | `on` | 开启关键进程监控 | process | `process.enabled` | 是 |
| `PROCESS_MONITOR_PERIOD` | `3` | 串行关键进程检查周期，秒 | process | `process.period_secs` | 是 |
| `PROCESS_RECALL_PERIOD` | `1` | 恢复失败后的长期重试周期，分钟 | process remediate | `process.recall_period_mins` | 是 |
| `PROCESS_RESTART_TIMEOUT` | `90` | 恢复命令超时，范围 30-300 秒 | process remediate | `process.restart_timeout_secs` | 是 |
| `PROCESS_ALARM_SUPRESS_NUM` | `5` | 使用命令告警时的抑制次数 | process alert | `process.alarm_suppress_count` | 是 |
| `PROCESS_MONITOR_DELAY` | `on` | daemon 模式启动时等待 systemd 进入 running/degraded | process runtime | `process.wait_system_ready` | 是 |
| `FILESYSTEM_MONITOR` | `on` | 开启 ext3/ext4 文件系统错误监控 | filesystem | `filesystem.enabled` | 是 |
| `SIGNAL_MONITOR` | `on` | 开启信号监控，依赖内核模块 | signal | `signal.enabled` | 是，若不重写内核侧需降级 |
| `DISK_MONITOR` | `on` | 开启磁盘空间监控 | disk | `disk.enabled` | 是 |
| `DISK_MONITOR_PERIOD` | `60` | 磁盘空间监控周期，秒 | disk | `disk.period_secs` | 是 |
| `INODE_MONITOR` | `on` | 开启 inode 使用率监控 | inode | `inode.enabled` | 是 |
| `INODE_MONITOR_PERIOD` | `60` | inode 监控周期，秒 | inode | `inode.period_secs` | 是 |
| `NETCARD_MONITOR` | `on` | 开启网卡/IP/路由事件监控，依赖内核模块 | network | `network.enabled` | 是，需设计无内核模块替代 |
| `FILE_MONITOR` | `on` | 开启 inotify 文件事件监控 | file_event | `file_event.enabled` | 是 |
| `CPU_MONITOR` | `on` | 开启 CPU 使用率监控 | cpu | `cpu.enabled` | 是 |
| `MEM_MONITOR` | `on` | 开启内存使用率监控 | memory | `memory.enabled` | 是 |
| `PSCNT_MONITOR` | `on` | 开启进程数/线程数监控 | process_count | `process_count.enabled` | 是 |
| `FDCNT_MONITOR` | `on` | 开启系统 fd 总数监控 | fd.system | `fd.system.enabled` | 是 |
| `PROCESS_FD_NUM_MONITOR` | `on` | 开启单进程 fd 数监控，依赖内核模块 | fd.process | `fd.process.enabled` | 是，需降级策略 |
| `CUSTOM_DAEMON_MONITOR` | `on` | 开启自定义 daemon 监控 | custom.daemon | `custom.daemon.enabled` | 是 |
| `CUSTOM_PERIODIC_MONITOR` | `on` | 开启自定义 periodic 监控 | custom.periodic | `custom.periodic.enabled` | 是 |
| `IO_DELAY_MONITOR` | `off` | 开启本地磁盘 IO 延迟监控 | iodelay | `iodelay.enabled` | 建议支持，默认关 |
| `ZOMBIE_MONITOR` | `off` | 开启僵尸进程数量监控 | zombie | `zombie.enabled` | 建议支持，默认关 |
| `NET_RATE_LIMIT_BURST` | `5` | 内核模块路由日志每秒限速，范围 0-100 | network route | `network.route_rate_limit_burst` | 是 |
| `FD_MONITOR_LOG_PATH` | `/var/log/fd_monitor.log` | 单进程 fd 监控独立日志路径 | fd.process output | `fd.process.log_path` | 是 |
| `CHECK_THREAD_MONITOR` | `on` | 内部监控线程自愈 watchdog | runtime watchdog | `runtime.watchdog.enabled` | 是 |
| `CHECK_THREAD_FAILURE_NUM` | `3` | watchdog 允许失败次数，范围 2-10 | runtime watchdog | `runtime.watchdog.failure_threshold` | 是 |

## 进程监控 `/etc/sysmonitor/process/*`

| 配置项名称 | 默认值 | 作用 | 影响的监控功能 | Rust 重构建议字段 | 是否必须支持 |
|---|---:|---|---|---|---|
| `USER` | `root` | 指定执行监控/恢复/停止命令的用户 | process | `process.items[].user` | 是 |
| `NAME` | 无，必配 | 进程或模块名 | process | `process.items[].name` | 是 |
| `MONITOR_COMMAND` | `pgrep -f $(which NAME)` | 返回 0 表示正常，非 0 表示异常 | process | `process.items[].check.command` | 是 |
| `RECOVER_COMMAND` | 空 | 异常时执行的恢复命令 | remediate | `process.items[].recover.command` | 是 |
| `STOP_COMMAND` | 空 | 恢复超时后执行的停止命令 | remediate | `process.items[].stop.command` | 是 |
| `CHECK_AS_PARAM` | off/空 | 将 `MONITOR_COMMAND` 返回码传给恢复命令 | process | `process.items[].recover.pass_check_code` | 是 |
| `MONITOR_MODE` | `serial` | `serial` 或 `parallel` | process runtime | `process.items[].mode` | 是 |
| `MONITOR_PERIOD` | 全局 `PROCESS_MONITOR_PERIOD` | parallel 进程单独周期 | process | `process.items[].period_secs` | 是 |
| `USE_CMD_ALARM` | off/空 | 使用命令进行告警/恢复告警 | alert | `process.items[].alert.use_command` | 是 |
| `ALARM_COMMAND` | 空 | 异常告警命令 | alert | `process.items[].alert.raise_command` | 是 |
| `ALARM_RECOVER_COMMAND` | 空 | 恢复告警命令 | alert | `process.items[].alert.clear_command` | 是 |

默认 process 配置包含 `acpid`, `cron`, `dbus`, `irqbalance`, `libvirtd-monitor`, `sshd`, `syslog`。

## 磁盘、inode、文件监控

| 配置项名称 | 默认值 | 作用 | 影响的监控功能 | Rust 重构建议字段 | 是否必须支持 |
|---|---:|---|---|---|---|
| `/etc/sysmonitor/disk: DISK` | `/`, `/var/log` | 监控挂载点 | disk | `disk.mounts[].path` | 是 |
| `/etc/sysmonitor/disk: ALARM` | `90` | 磁盘空间告警百分比 | disk | `disk.mounts[].alarm_percent` | 是 |
| `/etc/sysmonitor/disk: RESUME` | `80` | 磁盘空间恢复百分比 | disk | `disk.mounts[].resume_percent` | 是 |
| `/etc/sysmonitor/inode: DISK` | `/`, `/var/log` | inode 监控挂载点 | inode | `inode.mounts[].path` | 是 |
| `/etc/sysmonitor/inode: ALARM` | `90` | inode 告警百分比 | inode | `inode.mounts[].alarm_percent` | 是 |
| `/etc/sysmonitor/inode: RESUME` | `80` | inode 恢复百分比 | inode | `inode.mounts[].resume_percent` | 是 |
| `/etc/sysmonitor/file` 行首路径 | `/usr/sbin/logrotate` | 被监控文件或目录，支持 `/etc/sysmonitor/file.d/` | file_event | `file_event.rules[].path` | 是 |
| `/etc/sysmonitor/file` 第二列 mask | `0x200` | `0x100` 添加，`0x200` 删除，`0x300` 两者 | file_event | `file_event.rules[].events` | 是 |

## 系统资源监控

| 配置项名称 | 默认值 | 作用 | 影响的监控功能 | Rust 重构建议字段 | 是否必须支持 |
|---|---:|---|---|---|---|
| `/etc/sysmonitor/cpu: ALARM` | `90` | 全局 CPU 使用率告警 | cpu | `cpu.global.alarm_percent` | 是 |
| `/etc/sysmonitor/cpu: RESUME` | `80` | 全局 CPU 使用率恢复 | cpu | `cpu.global.resume_percent` | 是 |
| `/etc/sysmonitor/cpu: MONITOR_PERIOD` | `60` | CPU 检查周期 | cpu | `cpu.period_secs` | 是 |
| `/etc/sysmonitor/cpu: STAT_PERIOD` | `300` | CPU 两次采样统计间隔 | cpu | `cpu.stat_period_secs` | 是 |
| `/etc/sysmonitor/cpu: DOMAIN` | 空 | 指定 CPU 域，支持 `0,1`、`2-3` 并可覆盖阈值 | cpu | `cpu.domains[]` | 是 |
| `/etc/sysmonitor/cpu: REPORT_COMMAND` | 空 | CPU 告警后执行一次的收集命令 | cpu remediate | `cpu.report_command` | 是 |
| `/etc/sysmonitor/memory: ALARM` | `90` | 内存告警百分比 | memory | `memory.alarm_percent` | 是 |
| `/etc/sysmonitor/memory: RESUME` | `80` | 内存恢复百分比 | memory | `memory.resume_percent` | 是 |
| `/etc/sysmonitor/memory: PERIOD` | `60` | 内存监控周期 | memory | `memory.period_secs` | 是 |
| `/etc/sysmonitor/pscnt: ALARM` | `1600` | 进程/线程数量绝对告警阈值 | process_count | `process_count.alarm_count` | 是 |
| `/etc/sysmonitor/pscnt: RESUME` | `1500` | 进程/线程数量恢复阈值 | process_count | `process_count.resume_count` | 是 |
| `/etc/sysmonitor/pscnt: PERIOD` | `60` | 进程/线程数量监控周期 | process_count | `process_count.period_secs` | 是 |
| `/etc/sysmonitor/pscnt: ALARM_RATIO` | `90` | 相对 `pid_max`/`threads-max` 的告警比例 | process_count | `process_count.alarm_ratio` | 是 |
| `/etc/sysmonitor/pscnt: RESUME_RATIO` | `80` | 相对恢复比例 | process_count | `process_count.resume_ratio` | 是 |
| `/etc/sysmonitor/pscnt: SHOW_TOP_PROC_NUM` | `10` | 线程告警时打印线程数 TOP 进程，0 表示关闭线程监控 | process_count | `process_count.thread_top_n` | 是 |
| `/etc/sysmonitor/sys_fd_conf: SYS_FD_ALARM` | `80` | 系统 fd 使用率告警 | fd.system | `fd.system.alarm_percent` | 是 |
| `/etc/sysmonitor/sys_fd_conf: SYS_FD_RESUME` | `70` | 系统 fd 使用率恢复 | fd.system | `fd.system.resume_percent` | 是 |
| `/etc/sysmonitor/sys_fd_conf: SYS_FD_PERIOD` | `600` | 系统 fd 监控周期 | fd.system | `fd.system.period_secs` | 是 |

## 内核事件相关配置

| 配置项名称 | 默认值 | 作用 | 影响的监控功能 | Rust 重构建议字段 | 是否必须支持 |
|---|---:|---|---|---|---|
| `/etc/sysmonitor/signal: SIGKILL` | `on` | 监控 SIGKILL 发送事件 | signal | `signal.rules.SIGKILL` | 是 |
| `/etc/sysmonitor/signal: SIGTERM` | `on` | 监控 SIGTERM 发送事件 | signal | `signal.rules.SIGTERM` | 是 |
| `/etc/sysmonitor/process_fd_conf: PR_FD_ALARM` | `80` | 单进程 fd 使用率告警阈值，写入 `/proc/fdthreshold` | fd.process | `fd.process.alarm_percent` | 是 |
| `/etc/sysmonitor/network` 行首 dev | 空表示全部 | 网卡名 | network | `network.rules[].device` | 是 |
| `/etc/sysmonitor/network` 第二列 event | 空表示全部 | `UP`, `DOWN`, `NEWADDR`, `DELADDR` | network | `network.rules[].events` | 是 |

## 自定义、IO、僵尸、日志配置

| 配置项名称 | 默认值 | 作用 | 影响的监控功能 | Rust 重构建议字段 | 是否必须支持 |
|---|---:|---|---|---|---|
| `/etc/sysmonitor.d/*: MONITOR_SWITCH` | `off`，模板为 `on` | 自定义项开关 | custom | `custom.items[].enabled` | 是 |
| `/etc/sysmonitor.d/*: TYPE` | 无，必配 | `daemon` 或 `periodic` | custom | `custom.items[].type` | 是 |
| `/etc/sysmonitor.d/*: EXECSTART` | 无，必配 | 自定义执行命令 | custom | `custom.items[].exec_start` | 是 |
| `/etc/sysmonitor.d/*: ENVIROMENTFILE` | 空 | 环境变量文件；源码拼写为 `ENVIROMENTFILE` | custom | `custom.items[].environment_file` | 是，需兼容拼写 |
| `/etc/sysmonitor.d/*: PERIOD` | 无 | periodic 周期 | custom.periodic | `custom.items[].period_secs` | 是 |
| `/etc/sysmonitor/iodelay: DELAY_VALUE` | `500` | 单次 IO 延迟阈值，毫秒 | iodelay | `iodelay.delay_threshold_ms` | 建议支持 |
| `/etc/sysmonitor/zombie: ALARM` | `500` | 僵尸进程数量告警 | zombie | `zombie.alarm_count` | 建议支持 |
| `/etc/sysmonitor/zombie: RESUME` | `400` | 僵尸进程数量恢复 | zombie | `zombie.resume_count` | 建议支持 |
| `/etc/sysmonitor/zombie: PERIOD` | `600` | 僵尸进程监控周期 | zombie | `zombie.period_secs` | 建议支持 |
| `/etc/sysmonitor/w_log_conf: WRITE_LOG_PATH` | `/var/log/sysmonitor.log` | `--normal` 模式写日志路径 | output | `output.file.path` | 是 |
| `/etc/sysmonitor/w_log_conf: UTC_TIME` | `on` | `--normal` 模式 UTC/本地时间 | output | `output.file.utc` | 是 |
| `/etc/rsyslog.d/sysmonitor.conf` | 模板 | daemon 模式 syslog 转 `/var/log/sysmonitor.log` | output | `output.syslog` | 是 |
| `logrotate.d/sysmonitor-logrotate` | rotate 30, size 2048k | 日志轮转 | output | `output.rotation` | 建议支持或交给系统 |

## 配置兼容性注意

- 主配置解析只识别 `KEY="VALUE"`，`=` 和 `"` 中间不能有空格。
- 多数功能配置要求 root-owned 0600/0700 权限；`open_cfgfile` 会拒绝 group/other 有权限的配置文件。
- 进程和自定义命令使用 `check_conf_file_valid` 阻止 `; | & $ > < ...` 等字符，但仍有 root 命令执行面。
- file monitor 对 `/proc`, `/sys`, `/dev` 路径拒绝监控；`/var/log` 下强制只监控删除事件。
- C 版环境变量字段拼写为 `ENVIROMENTFILE`，Rust 若要兼容旧配置应保留该拼写并可额外支持正确拼写。
