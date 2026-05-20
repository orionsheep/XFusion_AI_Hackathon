# 第 1 阶段总结

## 完成情况

- 已创建工作目录：`/home/xfusion/rust-sysmonitor-work`
- 已从 AtomGit 成功拉取原始 C 版仓库：`https://atomgit.com/openeuler/sysmonitor.git`
- 已记录源码结构、构建文件、配置和服务文件：
  - `../baseline_logs/source_tree.txt`
  - `../baseline_logs/root_ls.txt`
  - `../baseline_logs/build_files.txt`
  - `../baseline_logs/config_service_files.txt`
- 已按要求保存关键 grep 结果到 `../baseline_logs/grep_*.txt`
- 已完成用户态 `sysmonitor` 构建，产物为 `sysmonitor-1.3.2/build/src/sysmonitor`
- 已尝试构建内核模块并记录失败原因
- 已尝试 `--normal`、`--daemon` 和 systemd 状态验证并记录真实结果
- 已完成配置清单和 C 到 Rust 模块映射文档
- 未创建 Rust 项目，未实现 Rust collector
- 未修改原始 C 源码

## 构建状态

用户态构建成功，但需要本地 `libboundscheck`：

- 首次构建失败：缺少 `securec.h`
- 处理方式：从 AtomGit 拉取 openEuler `libboundscheck`，本地 `make` 生成 `libboundscheck.so`
- 成功构建命令记录：`../baseline_logs/cmake_build_sysmonitor_with_local_boundscheck.out`

内核模块构建失败：

- 失败文件：`module/signo_catch.c`
- 失败原因：当前 Ubuntu 6.17 kernel header 的 `get_file_rcu` API 与源码不兼容，且 `-Werror` 终止构建
- 日志：`../baseline_logs/module_make.out`

## 运行状态

当前环境未能完整运行 C 版 sysmonitor：

- `--normal`：失败于 `/var/log/sysmonitor.log` 权限，日志见 `../baseline_logs/run_normal_no_install.out`
- `--daemon`：失败于缺少 `/etc/sysconfig/sysmonitor`，journal 见 `../baseline_logs/run_daemon_journal.out`
- systemd：`sysmonitor.service` 未安装，见 `../baseline_logs/systemctl_status_sysmonitor.out`
- root：当前用户非交互 sudo 失败，见 `../baseline_logs/environment_info.txt`

## 核心监控功能

已识别的核心功能：

- 关键进程监控与恢复
- ext3/ext4 文件系统错误监控
- 磁盘空间监控
- inode 使用率监控
- 文件新增/删除 inotify 监控
- CPU 使用率监控
- 内存使用率监控
- 进程数/线程数监控
- 系统 fd 总数监控
- 单进程 fd 事件监控
- signal 事件监控
- 网卡、IP 地址、路由事件监控
- 自定义 daemon 监控
- 自定义 periodic 监控
- 本地磁盘 IO 延迟监控
- 僵尸进程数量监控
- 内部线程 watchdog 和 reload 机制

## Rust 重构优先级建议

P0：先实现不依赖内核模块、可非 root 测试的核心 collector：

- config legacy parser
- runtime foreground/reload/pidfile/logging
- cpu
- memory
- disk
- inode
- process_count
- fd_system
- file_event
- process monitor 的 check/recover 框架

P1：实现依赖 OS 事件或进程管理的功能：

- custom daemon
- custom periodic
- network 基于 rtnetlink 的用户态替代
- fd_process 的 `/proc/*/fd` 周期扫描降级实现
- watchdog

P2：实现复杂或平台相关能力：

- signal 监控的 eBPF/audit/内核模块替代方案
- ext filesystem netlink 兼容或替代
- iodelay
- zombie

## 阻塞点和风险

- C 版强依赖 root、systemd、固定 `/etc`/`/var` 路径，不利于非 root 测试。
- 内核模块与当前内核 API 不兼容，比赛环境若不是 openEuler 目标内核，需要替代方案。
- signal、process fd、network/route 事件由内核模块提供，不能简单按用户态 C 代码复刻。
- 进程恢复、自定义监控大量执行 root 命令，Rust 需要更严格的命令执行和权限模型。
- C 配置解析宽松但不统一，Rust 要兼容旧语法并给出可诊断错误。
- 日志是行为基线的一部分，Rust 需要保留关键文本格式或提供兼容 formatter。

## 进入第 2 阶段前需确认

- Rust 版是否必须完全兼容 `/etc/sysconfig/sysmonitor` 和 `/etc/sysmonitor/*` 旧配置路径。
- signal、process fd、network/route 是否允许用用户态 netlink/procfs/eBPF 替代内核模块。
- 比赛演示环境是否提供 root、systemd、openEuler 内核和可加载模块能力。
- 日志格式是否要求逐字兼容，还是允许结构化日志加兼容输出。
- 进程恢复命令是否需要实际执行，还是先以 dry-run/mock 模式覆盖测试。
