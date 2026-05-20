# Rust SysMonitor AI Fleet 设计说明

## 1. 项目背景与目标

本项目面向“Rust 重构操作系统智能监控模块”赛题。目标是在分析原 C 版 openEuler sysmonitor 的基础上，用 Rust 重构核心监控能力，并加入本地 AI-lite 智能分析、可解释处置建议和安全 dry-run 闭环，最终在 15 台 VM 上验证多主机 Agent Fleet 的真实运行能力。

项目主线不是通用 PaaS 或复杂部署平台，而是操作系统监控模块的 Rust 重构与智能运维增强。

## 2. 原 C sysmonitor 分析

Stage 1 对原 C sysmonitor 做了构建、运行和模块映射分析，文档位于：

```text
/home/xfusion/rust-sysmonitor-work/sysmonitor/docs/c_rewrite_map.md
/home/xfusion/rust-sysmonitor-work/sysmonitor/docs/stage1_summary.md
```

Rust 实现保留了 C 版 sysmonitor 的核心思想：周期采集系统指标、识别异常状态、生成告警事件，并通过配置控制采集项和阈值。Rust 版本进一步补充了类型安全、结构化事件、AI-lite 分析和多主机 Controller。

## 3. Rust 重构总体架构

主要模块：

- `cli`：提供 `run`、`once`、`check-config`、`explain`、`remediate`、`agent`、`controller` 命令。
- `daemon`：单机监控循环，周期调用 enabled collectors。
- `config`：TOML 配置加载和校验。
- `collectors`：CPU、Memory、Disk、Inode、Process、FD、Zombie、File Event、Network、I/O Delay、Custom。
- `event`：统一 `SystemEvent`、`MetricSnapshot`、状态机和 severity。
- `ai`：本地 AI-lite anomaly、trend、root cause、policy、explanation。
- `remediate`：allowlist、dry-run executor、verification stub。
- `controller`：Fleet host registry、event ingestion、incident aggregation、dashboard、minimal remote task dry-run。
- `agent`：每台 VM 上运行 collector、AI-lite 分析、heartbeat 和事件上报。

## 4. 核心监控能力

| 能力 | 数据来源 | 输出 |
|---|---|---|
| CPU | `/proc/stat` | `cpu.usage` |
| Memory | `/proc/meminfo` | memory/swap usage |
| Disk | 文件系统 statvfs | mount usage |
| Inode | 文件系统 statvfs | inode usage |
| Process / Thread | `/proc/<pid>/status` | process count、thread count、top process |
| FD | `/proc/sys/fs/file-nr`、`/proc/<pid>/fd` | FD usage、top FD process |
| Zombie | `/proc/<pid>/status` | zombie count、top zombies |
| File Event | notify/inotify | create、modify、delete、rename |
| Network | `/sys/class/net`、`/proc/net/dev` | interface add/remove/up/down、traffic metrics |
| I/O Delay | `/proc/diskstats` | busy percent、ops/sec、await approx |
| Custom | `std::process::Command` with command+args | custom ok/fail/timeout |

所有 collector 统一输出 `SystemEvent` JSON，便于 daemon、AI 和 Controller 消费。

## 5. 异常识别与状态机

系统使用 threshold + state machine 识别告警和恢复：

- `Info`：正常采样或 ready/summary。
- `Warning`：中等风险，例如 CPU high、file deleted、custom failed。
- `Critical`：高风险，例如 disk high、inode high、process down、关键 network down。

状态机避免同一指标在阈值附近重复刷告警，并支持 recovered 事件。

## 6. AI-lite 智能分析

Stage 4 实现本地 AI-lite，不调用外部 LLM，也不是请求转发。

Pipeline：

1. anomaly classifier：按 event_type、severity、evidence 归类风险。
2. trend analyzer：基于单事件规则和 recent_events 滑动窗口判断 Rising/Falling/Stable。
3. root cause analyzer：用可追溯 evidence 生成根因判断。
4. suggestion generator：生成安全、具体的运维建议。
5. remediation planner：生成 dry-run 处置计划。
6. explanation generator：输出面向运维人员的解释文本。

输出结构是 `AiAnalysisReport`，包含 `risk_level`、`confidence`、`diagnosis`、`root_cause`、`trend`、`findings`、`evidence`、`suggested_actions`、`remediation_plan` 和 `explanation`。

## 7. 处置闭环

处置默认是 dry-run：

- `remediate --dry-run` 不执行命令。
- allowlist 精确匹配 command 和 args。
- 输出 `would_execute`、`safety_checks`、`executed=false`。
- 不自动 kill 未知进程。
- 不删除未知路径。
- 不修改真实网卡。
- 不重启未知服务。

Stage 6 最小远程任务能力也保持 Safe Mode dry-run，只用于证明 Controller 能安全记录和审计处置任务。

## 8. 15 VM Fleet 验证

Stage 5.5 将 release binary 部署到 15 台 VM：

- controller：control-plane
- web：2 台
- app：2 台
- db：2 台
- cache：2 台
- queue：1 台
- ops：2 台
- edge：3 台

每台 agent 注册到 Controller，周期发送 heartbeat，上传本机 SystemEvent 和 AI report。Controller 维护 host registry、recent events、incidents，并提供 Dashboard。

最终 evidence 显示：

```text
total_hosts=15
online_hosts=15
```

## 9. 安全性与健壮性

- Rust 类型和所有权模型减少内存安全风险。
- 生产路径使用 `Result<T, MonitorError>` 返回错误。
- 单 collector 失败不会导致 daemon 整体崩溃。
- Controller 单请求失败不会崩溃。
- Agent 上报失败会继续本地监控。
- 配置有校验。
- Ctrl+C/退出路径清理 pid 文件。
- remediation 默认 dry-run。
- Stage 6 保持 Safe Mode，不启用 Danger Mode 真实执行。

## 10. 当前限制与 Future Work

当前不做完整 PaaS 部署平台，不把 Docker Compose / PostgreSQL / Redis / Nginx 一键部署作为主线。

Future work：

- Claude Agent SDK / LLM FleetOps Planner：根据自然语言生成计划，但必须调用现有安全 API。
- 更强的多主机 root cause correlation。
- 持久化 Controller 数据库。
- 更完整的 rollback verifier。

本次比赛提交重点保持在 Rust sysmonitor 重构、AI 智能监控闭环和 15 VM Fleet 验证。
