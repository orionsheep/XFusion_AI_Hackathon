# Rust SysMonitor AI Fleet

Rust SysMonitor AI Fleet 是对 openEuler C 版 sysmonitor 的 Rust 重构与智能运维增强项目。项目实现了真实 Linux 操作系统监控、异常识别、本地 AI-lite 分析、可解释处置 dry-run、Controller/Dashboard/Agent Fleet，并在 15 台 VM 上完成验证。

## 赛题对应关系

赛题要求是使用 Rust 重构操作系统智能监控模块，并引入 AI 能力形成“感知-分析-处置”闭环。本项目对应实现：

- Rust 重构 sysmonitor 核心监控能力。
- CPU、Memory、Disk、Inode、Process、FD、Zombie、File Event、Network、I/O Delay、Custom collectors。
- 本地 AI-lite anomaly / trend / root cause / explanation。
- remediation dry-run、allowlist、safety checks。
- 15 VM Agent Fleet 真实环境验证。

## 核心能力

- 单机 daemon：`cargo run -- run --config ./config/sysmonitor.toml`
- 单次采集：`cargo run -- once --collector cpu --config ./config/sysmonitor.toml`
- 配置校验：`cargo run -- check-config --config ./config/sysmonitor.toml`
- AI 分析：`cargo run -- explain --event ./tests/fixtures/high_disk_event.json`
- 处置 dry-run：`cargo run -- remediate --event ./tests/fixtures/high_disk_event.json --dry-run`
- Controller：`cargo run -- controller run --config ./config/controller.toml`
- Agent：`cargo run -- agent run --config ./config/agent.toml`

## Collector 列表

| Collector | 数据来源 |
|---|---|
| CPU | `/proc/stat` |
| Memory | `/proc/meminfo` |
| Disk | statvfs |
| Inode | statvfs |
| Process / Thread | `/proc/<pid>/status` |
| FD | `/proc/sys/fs/file-nr`、`/proc/<pid>/fd` |
| Zombie | `/proc/<pid>/status` |
| File Event | notify/inotify |
| Network | `/sys/class/net`、`/proc/net/dev` |
| I/O Delay | `/proc/diskstats` |
| Custom | safe command + args |

## AI-lite 分析

AI-lite 完全本地运行，不调用外部 LLM，不调用 Claude/OpenAI API，也不是请求转发。它包含：

- anomaly classifier
- trend analyzer
- root cause analyzer
- suggestion generator
- remediation planner
- explanation generator

输出 `AiAnalysisReport`，包含 `risk_level`、`diagnosis`、`root_cause`、`evidence`、`suggested_actions` 和 `explanation`。

## remediation dry-run

默认只做 dry-run：

- `executed=false`
- 输出 `would_execute`
- 输出 `safety_checks`
- allowlist 精确匹配 command + args
- 不自动 kill 进程
- 不删除未知路径
- 不修改真实网卡
- 不重启未知服务

## Controller / Dashboard / 15 VM Fleet

Stage 5.5 已将 agent fleet 部署到 15 台 VM。Controller API：

```text
http://192.168.150.10:8080
```

Dashboard：

```text
http://192.168.150.10:8080/dashboard
```

最终 evidence 显示：

```text
total_hosts=15
online_hosts=15
```

## Stage 6 收束说明

Stage 6 已收束为“Final Scoring Alignment + Minimal Remote Task Dry-run Verification”。复杂 Docker Compose / PostgreSQL / Redis / Nginx 一键部署不是比赛主线，仅作为 future work / optional extension。默认配置保持 Safe Mode 和 dry-run only。

## 最终验证命令

```bash
cargo fmt --check
cargo build
cargo test
cargo build --release
scripts/run_final_validation.sh
```

最终证据位于：

```text
final-evidence/
```

## 提交材料

- 根目录 `demo-video.mp4`：最终演示视频
- `rust-sysmonitor-ai-source-final.tar.gz`：已按当前 `01_source/rust-sysmonitor-ai/` 刷新
- `rust-sysmonitor-ai-final-evidence.tar.gz`：已按当前 `final-evidence/` 刷新
- `rust-sysmonitor-ai-submission-final.tar.gz`：已按当前提交材料刷新
- `docs/final_design_document.md`
- `docs/score_mapping_table.md`
- `docs/final_validation_report.md`
- `docs/final_demo_script.md`
- `docs/submission_checklist.md`
