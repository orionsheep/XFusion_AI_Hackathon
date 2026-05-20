# 最终演示视频脚本

建议视频控制在 6-8 分钟。演示重点是 Rust 重构 sysmonitor、AI-lite 智能监控闭环和 15 VM Fleet 验证，不展示复杂部署平台或 Danger Mode。

## 0:00 - 0:30 项目介绍

一句话介绍：

```text
Rust SysMonitor AI Fleet 是对 openEuler C 版 sysmonitor 的 Rust 重构，实现了完整操作系统监控、AI-lite 本地异常分析、可解释处置 dry-run，并在 15 台 VM 上验证 Agent Fleet 多主机运行能力。
```

展示目录：

```bash
pwd
ls
```

## 0:30 - 1:20 构建与测试

展示命令：

```bash
cargo fmt --check
cargo build
cargo test
cargo build --release
```

讲解要点：

- Rust 工程可直接构建。
- 单元测试覆盖 collector、配置校验、AI-lite、remediation、controller API。
- 最终验证日志在 `final-evidence/01_build_test/`。

## 1:20 - 2:30 核心监控能力

展示 once collector：

```bash
cargo run -- once --collector cpu --config ./config/sysmonitor.toml
cargo run -- once --collector memory --config ./config/sysmonitor.toml
cargo run -- once --collector disk --config ./config/sysmonitor.toml
cargo run -- once --collector process --config ./config/sysmonitor.toml
cargo run -- once --collector fd --config ./config/sysmonitor.toml
cargo run -- once --collector zombie --config ./config/sysmonitor.toml
cargo run -- once --collector file_event --config ./config/sysmonitor.toml
cargo run -- once --collector network --config ./config/sysmonitor.toml
cargo run -- once --collector iodelay --config ./config/sysmonitor.toml
cargo run -- once --collector custom --config ./config/sysmonitor.toml
```

讲解要点：

- 这些 collector 读取真实 Linux 数据源，不是 stub。
- 覆盖 CPU、内存、磁盘、inode、进程、线程、FD、僵尸进程、文件事件、网络、I/O、自定义监控。
- 证据在 `final-evidence/02_collectors/`。

## 2:30 - 3:30 Control Center 前端主流程

打开：

```text
http://39.107.221.247:18080/control-center
```

展示 Claude Design Control Center：

1. 左侧菜单切换：集群总览、主机列表、事件中心、指标监控、AI 分析、处置建议、远程任务、审计日志。
2. Topbar 显示 `Live API` 或明确的 fallback 状态。
3. 集群总览展示 Fleet Overview、风险主机、recent incidents。
4. 主机列表展示 host、role、status、risk、heartbeat、event count。
5. Legacy dashboard 链接仍可打开 `/dashboard`。

说明：页面没有 Web SSH terminal、没有任意命令输入、没有 Danger Mode。

## 3:30 - 4:40 AI-lite 分析

展示命令：

```bash
cargo run -- explain --event ./tests/fixtures/high_disk_event.json
cargo run -- explain --event ./tests/fixtures/custom_failed_event.json
```

讲解输出字段：

- `risk_level`
- `diagnosis`
- `root_cause`
- `evidence`
- `suggested_actions`
- `explanation`

强调：

```text
AI-lite 是本地规则、趋势和证据链分析，不调用外部 LLM，也不是请求转发。
```

## 4:40 - 5:30 remediation dry-run

展示命令：

```bash
cargo run -- remediate --event ./tests/fixtures/high_disk_event.json --dry-run
cargo run -- remediate --event ./tests/fixtures/process_down_event.json --dry-run
```

重点讲解：

- `executed=false`
- `would_execute`
- `safety_checks`
- allowlist / policy 结果

说明：

```text
默认不自动 kill 进程、不删除未知路径、不修改网络接口。处置建议可解释，真实执行受 allowlist 限制。
```

## 5:30 - 6:40 Claude Design Control Center 联动验证

打开：

```text
http://39.107.221.247:18080/control-center
```

前端演示流程：

1. 打开 `/control-center`，展示 Claude Design 多页面 UI。
2. 点击顶部“刷新”，说明 Network 会请求 fleet/hosts/events/incidents，Last sync 会更新。
3. 展示集群拓扑分组：控制面 1、WEB 2、应用 2、数据库 2、缓存 2、消息队列 1、演练 2、边缘 3。
4. 展示主机列表，说明 `role=unknown` 时只按 hostId pattern 做分类 fallback，未新增假主机。
5. 指出 events/min 是最近 60 秒事件数，不再使用累计 event_count；资源指标优先来自 `host.latest_metrics`，旧 Controller 场景会从 recent events 的真实 metrics 兜底提取，缺失显示“等待采样”/`N/A`。
6. 切换事件中心和 AI 分析，展示 incidents/events。
7. 点击“生成 AI 报告”，展示 `/api/demo/generate-ai-report` 返回的本地 AI-lite report。
8. 打开“AI 问答”，点击预设问题“当前集群风险最高的主机是哪台？”，说明前端只调用 `/api/ai-chat` 和 `/api/ai-chat/status`，API Key 只在 Rust Controller 环境变量中。
9. 展示 Answer Card、Agent Trace、Tool Calls、Evidence、Used Context、Suggested Actions 和 Safety Notes；说明 `agent_mode=agent_workflow_adapter`，有 key 时 `mode=llm`，无 key 时 `fallback_no_api_key`，模型失败时 `fallback_api_error`。
10. 在“最终 Demo 验证面板”点击 Collector Demo，例如 CPU 或 Disk。
11. 选择 `high_disk_event`，点击 AI-lite Explain，展示 risk、diagnosis、root_cause、evidence、suggested_actions。
12. 点击 Remediation Dry-run，强调 `executed=false`、allowlist、safety checks。
13. 点击 Trigger File Event 或 Custom Fail，这是服务端固定安全动作，不支持任意 host/command。
14. 观察 Recent Events / Incidents 刷新。
15. 打开 `/dashboard` 作为 legacy dashboard 补充。

讲解要点：

- 15 台 VM 注册到 Controller。
- heartbeat 在线。
- events 持续上报。
- Control Center 展示 fleet overview、host table、events、incidents、AI explain、remediation dry-run。
- 页面数据来自真实 Rust Controller API，不使用未标注的静态假数据。
- AI 问答是 FleetOps Agentic Workflow：按 intent classification、context gathering、tool calls、local preanalysis、LLM reasoning、safety review、final answer 展示完整轨迹；它只读 Controller 上下文，不执行 SSH、命令或处置动作。
- 如果某项指标显示“等待采样”，说明该主机当前 API 样本中还没有该 collector 的最新指标；Demo 优先展示已经有完整 CPU/Memory/Disk/FD/Zombie 的节点。

## 6:40 - 7:20 最小远程 dry-run 验证

展示：

```bash
scripts/run_final_validation.sh --skip-local-checks
```

讲解：

- Safe Mode。
- dry-run only。
- 三类处置任务只生成计划和 audit。
- 危险 `rm -rf /` 被拒绝。

## 7:20 - 结束 总结

总结：

```text
本项目完成了 C sysmonitor 到 Rust 的安全重构，覆盖核心 OS 监控能力；在本地实现 AI-lite 异常分析、趋势判断、根因解释和 dry-run 处置闭环；并通过 15 VM Fleet 验证多主机真实运行能力。
```

最后强调：

- 复杂分布式部署平台不是主线。
- Claude Agent SDK / 外部 LLM 是 future work。
- 本次提交聚焦赛题核心：Rust 重构操作系统智能监控模块。
