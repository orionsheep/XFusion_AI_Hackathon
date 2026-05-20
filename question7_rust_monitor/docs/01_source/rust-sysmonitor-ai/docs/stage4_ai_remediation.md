# Stage 4 AI-lite Analysis and Remediation Loop

## Stage 4 实现内容

Stage 4 为 `rust-sysmonitor-ai` 增加本地 AI-lite 智能运维闭环：

- anomaly classifier：按 `SystemEvent.event_type`、severity、metrics、evidence 分类异常。
- trend analyzer：基于单事件规则和可选历史窗口做轻量趋势判断。
- root cause analyzer：用规则和证据链生成根因判断。
- suggestion generator：为不同事件生成可执行的运维建议。
- remediation planner：根据事件生成处置计划。
- allowlist：对可执行动作做精确匹配。
- dry-run executor：默认只输出 would_execute，不执行命令。
- verifier stub：作为闭环的一部分说明 dry-run 不能证明真实恢复。
- daemon AI 输出：daemon 对 Warning/Critical 事件输出 AI 分析 JSON。

## 为什么 Stage 4 不调用外部 LLM

比赛要求系统真实可运行，并具备自主可控的决策逻辑。Stage 4 的目标是先形成可审计、可离线运行的本地闭环，因此不调用外部 LLM、Claude API、OpenAI API，也不接入 Claude Agent SDK。

本阶段不是请求转发，也不是透传代理。所有分析均来自本地规则、指标统计、事件 evidence 和安全策略。后续 Stage 6 才会在此基础上引入 Claude Agent SDK / LLM FleetOps Agent 做高级跨主机推理。

## 本地 AI-lite 架构

### anomaly classifier

`src/ai/anomaly.rs` 将事件映射为 `AiFinding` 和 `AiRiskLevel`：

- Critical：`disk_usage_high`、`inode_usage_high`、`process_watch_down`、`process_down`、真实业务接口 `network_interface_down`
- High：`memory_usage_high`、`fd_usage_high`、`iodelay_high`、`zombie_process_high`、`process_count_high`
- Medium：`cpu_usage_high`、`thread_count_high`、文件删除/修改/重命名、custom failed/timeout、file watch error
- Low：summary、ready、heartbeat、ok、recovered、network up/added

### trend analyzer

`src/ai/trend.rs` 支持两种模式：

- 单事件规则：`high/down/failed` 推断 Rising，`recovered/up` 推断 Falling，`summary/ok/ready` 推断 Stable。
- 滑动窗口：从 recent events 中提取同名 metric，用首尾差计算 slope。

支持的 metric 包括 CPU、Memory、Disk、Inode、FD、I/O Delay、Process、Thread、Zombie、Custom exit code。

### root cause analyzer

`src/ai/root_cause.rs` 根据事件类型和 evidence 生成自然语言根因判断。例如：

- 磁盘高水位会区分 `/var/log` 日志增长、数据库/数据目录风险和 `/mnt/sysmonitor-disk-test` 测试 fill.bin 场景。
- FD 高水位会引用 top FD process evidence。
- Zombie 高水位会提示父进程未 wait。
- Network down 会区分 dummy/xmon/test 接口和真实业务接口。

没有证据时，报告会明确说明“证据不足，以下为基于事件类型的初步判断”。

### suggestion generator

`src/ai/policy.rs` 为每类事件生成至少两条具体建议，高风险事件至少三条。建议会明确哪些动作不会自动执行，例如不自动 kill 未知进程、不自动修改真实网卡、不自动删除未知路径。

### remediation planner

`src/remediate/mod.rs` 根据事件生成 `RemediationPlan`：

- `process_watch_down`：命中 `restart_demo_worker` allowlist 时生成 restart demo worker dry-run plan。
- `disk_usage_high`：仅当 evidence/labels 显示 `/mnt/sysmonitor-disk-test` 时生成 `cleanup_test_disk_fill` plan。
- `custom_monitor_failed`：仅当 evidence 显示 `/tmp/sysmonitor-custom-fail` 时生成 `recover_custom_fail` plan。
- CPU、Memory、FD、Zombie、Network、I/O、File 事件默认只建议人工检查，不生成危险动作。

## AI 自主可控说明

- 不依赖外部大模型 API。
- 不调用 Claude API。
- 不调用 OpenAI API。
- 不接入 Claude Agent SDK。
- 不需要网络。
- 不是简单请求转发。
- 不是透传代理。
- 规则和 evidence 都在本地源码中可审计。

## 风险等级定义

- Low：信息、恢复、ready、summary、ok 等低风险事件。
- Medium：需要运维关注但通常不代表立即中断的异常。
- High：可能影响服务稳定性或资源耗尽的异常。
- Critical：容量、关键进程或真实网络接口等可能直接导致业务不可用的异常。

## 处置策略与 allowlist

allowlist 配置位于 `config/remediation.toml` 和 `config/sysmonitor.toml` 的 `[remediation]` 区域。每个动作必须精确匹配：

- name
- event_type
- command
- args
- requires_root
- risk

命令和参数分离执行，不经过 shell。禁止 `;`、`&&`、`||`、`|`、反引号、`$(`、`>`、`<` 等 shell 组合字符。

## dry-run 机制

默认 `remediation.mode = "suggest"` 且 `dry_run_default = true`。`remediate --dry-run` 永不执行命令，只输出：

- `RemediationPlan`
- `would_execute`
- `safety_checks`
- `executed = false`
- verifier stub

即使以后设置 `mode = "auto"`，真实执行也必须完全命中 allowlist。

## 安全边界

- 不自动 kill 进程：CPU、Memory、FD、Zombie 等场景只建议调查，避免误杀业务。
- 不自动修改真实网卡：Network down 只产生建议，避免破坏连通性。
- 不自动删除未知路径：只有 `/mnt/sysmonitor-disk-test/fill.bin` 测试文件命中 allowlist。
- 不自动重启未知服务：只允许 demo worker 的显式 allowlist 动作。

## CLI 示例

Explain：

```bash
cargo run -- explain --event ./tests/fixtures/high_cpu_event.json
cargo run -- explain --event ./tests/fixtures/high_disk_event.json
```

Remediate dry-run：

```bash
cargo run -- remediate --event ./tests/fixtures/process_down_event.json --dry-run
cargo run -- remediate --event ./tests/fixtures/high_disk_event.json --dry-run
cargo run -- remediate --event ./tests/fixtures/custom_failed_event.json --dry-run
```

## daemon AI 输出

daemon 仍先输出原始 `SystemEvent` JSON。对 Warning/Critical 事件，daemon 紧随其后输出 `ai_report_json`，包含：

- risk_level
- diagnosis
- root_cause
- trend
- suggested_actions
- remediation_plan
- explanation

AI 分析失败不会导致 daemon 退出。

## 当前限制

- 尚未实现 controller/dashboard。
- 尚未实现多主机 root cause。
- 尚未接入 Claude Agent SDK FleetOps Agent。
- verifier 仍是 stub，不会假装 dry-run 已经恢复。
- 后续 Stage 5 实现 Agent Fleet 和控制面板。
- 后续 Stage 6 引入 Claude Agent SDK 做高级跨主机推理。
