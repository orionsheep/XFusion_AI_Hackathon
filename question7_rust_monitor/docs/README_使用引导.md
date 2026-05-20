# 赛题7 Rust 智能监控模块交付整理包

整理时间：2026-05-19 00:47 CST  
整理依据：

- 题目文档：`06_desktop_guides/赛题7_RUST重构操作系统智能监控模块_16955000 (1).docx`
- 本机 Codex 历史记录：`~/.codex/history.jsonl`，仅用于梳理工作脉络，未原样打包
- 两天内主要工作目录：`/home/xfusion/rust-sysmonitor-work`
- 桌面上的部署教程、讲解材料和用户安装方案

已验证：在原始工程目录执行 `cargo fmt --check && cargo build && cargo test` 通过；整理后又在交付包源码上执行 `CARGO_TARGET_DIR=/tmp/sysmonitor_delivery_target cargo test`，Rust 测试共 `162` 个通过，失败 `0` 个。

## 目录说明

| 目录 | 内容 |
|---|---|
| `00_overview/` | 题目要求摘要、Codex 历史工作脉络、整理清单和排除说明 |
| `01_source/rust-sysmonitor-ai/` | Rust 重构主工程，包含源码、配置、脚本、前端、测试、文档和 evidence |
| `02_test_lab/test-lab/` | 单机场景测试脚本、异常触发脚本、fixtures、轻量负载演示台 |
| `03_multi_host_lab/multi-host-lab/` | 15VM 实验环境脚本、inventory、cloud-init、部署证据；未包含 VM 镜像和私钥 |
| `04_original_c_baseline/` | 原始 C 版 sysmonitor 源码、libboundscheck 源码、阶段 1 基线日志 |
| `05_submission_materials/submission/` | 已整理过的提交材料、最终设计文档、验证报告、打包占位说明 |
| `06_desktop_guides/` | 桌面上的题目 HTML、VM 接入教程、公网 VPS 接入教程、安装方案、设计交接 zip |
| `07_local_tunnel_scripts/` | 本机生成的 SSH/端口转发脚本和 systemd tunnel service |
| `08_release_archives/` | 各阶段源码/证据 tar.gz，包含阶段 2 到最终提交归档 |

## 演示视频

最终演示视频已放在本整理包根目录：

```text
demo-video.mp4
```

视频由桌面原始录屏 `第七题视频总.mov` 无损转封装而来，保留 HEVC/AAC 编码，分辨率 1920x1080，时长约 5 分 30 秒。

最终目录长这样：

```text
赛题7_Rust智能监控模块_交付整理_20260519/
  demo-video.mp4
  README_使用引导.md
  技术架构与实现说明.html
  01_source/
  02_test_lab/
  ...
```

## 快速构建与测试

进入主工程：

```bash
cd ~/Desktop/赛题7_Rust智能监控模块_交付整理_20260519/01_source/rust-sysmonitor-ai
```

建议先跑完整验证：

```bash
cargo fmt --check
cargo build
cargo test
cargo build --release
```

常用单机命令：

```bash
# 检查配置
cargo run -- check-config --config ./config/sysmonitor.toml

# 单次采集
cargo run -- once --collector cpu --config ./config/sysmonitor.toml
cargo run -- once --collector memory --config ./config/sysmonitor.toml
cargo run -- once --collector disk --config ./config/sysmonitor.toml

# 前台运行监控 daemon
cargo run -- run --config ./config/sysmonitor.toml

# 本地 AI-lite 分析
cargo run -- explain --event ./tests/fixtures/high_disk_event.json

# 处置 dry-run，不会真实执行修改
cargo run -- remediate --event ./tests/fixtures/high_disk_event.json --dry-run
```

## 启动控制中心

默认配置位于 `config/controller.toml`，监听 `0.0.0.0:8080`：

```bash
cd ~/Desktop/赛题7_Rust智能监控模块_交付整理_20260519/01_source/rust-sysmonitor-ai
cargo run -- controller run --config ./config/controller.toml
```

本机访问：

```text
http://127.0.0.1:8080/control-center
http://127.0.0.1:8080/dashboard
```

如果要按之前演示环境走公网 `18080`，看 `06_desktop_guides/新增公网VPS接入总控制中心教程.html`、`06_desktop_guides/VM启动并接入总控制中心教程.html` 和 `07_local_tunnel_scripts/reverse-web18080.service`。教程里的公网地址和端口是演示环境用的，换机器时需要按实际控制中心地址修改。

## 启动 Agent

默认 Agent 配置位于 `config/agent.toml`，会把数据上传到 `http://127.0.0.1:8080`：

```bash
cd ~/Desktop/赛题7_Rust智能监控模块_交付整理_20260519/01_source/rust-sysmonitor-ai
cargo run -- agent run --config ./config/agent.toml
```

多主机部署时，需要为每台机器生成自己的 `host_id`、`role` 和 `controller_url`。15VM 的批量部署脚本在：

```text
01_source/rust-sysmonitor-ai/scripts/
03_multi_host_lab/multi-host-lab/scripts/
```

重点脚本：

```text
scripts/start_controller.sh
scripts/install_agent_to_vms.sh
scripts/start_agents_on_vms.sh
scripts/check_fleet_status.sh
scripts/collect_fleet_evidence.sh
```

## AI 问答与模型配置

系统内置本地 fallback 和 Agentic Workflow 风格的上下文分析。没有 API Key 时仍可回答，不会中断演示。

需要接入比赛模型时，只在当前 shell 临时设置环境变量：

```bash
export XFORGE_MODEL_BASE_URL="http://218.28.9.108:50053/v1"
export XFORGE_MODEL_NAME="xfusion/DeepSeek-V4-Flash"
export XFORGE_MODEL_API_KEY="替换成真实 key"
cargo run -- controller run --config ./config/controller.toml
```

安全约束：

- `.env` 未打包，`.env.example` 只保留占位符
- API 状态接口不返回 Key
- AI 问答不执行命令
- 处置默认是 dry-run 和 allowlist

## 轻量负载演示台

用于在不压垮机器的前提下制造 CPU/内存/I/O 等动态负载，让控制中心图表有可见变化。

本机启动：

```bash
cd ~/Desktop/赛题7_Rust智能监控模块_交付整理_20260519/02_test_lab/test-lab/fleet-load-demo
export LOAD_DEMO_TOKEN="change-this-token"
python3 load_demo.py --host 127.0.0.1 --port 18088 --token "$LOAD_DEMO_TOKEN"
```

访问：

```text
http://127.0.0.1:18088
```

绑定到公网或非 loopback 地址时必须设置 token。多 VM 控制方式参考：

```text
02_test_lab/test-lab/fleet-load-demo/README.md
02_test_lab/test-lab/fleet-load-demo/targets.example.json
07_local_tunnel_scripts/start-fleet-load-demo-agent-tunnels.sh
```

## 15VM 环境

15VM 创建、角色、网络和验证脚本在：

```text
03_multi_host_lab/multi-host-lab/
```

常用命令：

```bash
cd ~/Desktop/赛题7_Rust智能监控模块_交付整理_20260519/03_multi_host_lab/multi-host-lab
scripts/check_host_for_vm.sh
scripts/create_lab_ssh_key.sh
scripts/validate_static_15node_plan.sh
scripts/run_15node_setup.sh
scripts/start_all_vms.sh
scripts/status_vms.sh
scripts/wait_for_vms_ssh.sh
scripts/verify_vm_network.sh
```

说明：

- `images/` 下的 Ubuntu cloud image 没有打包，体积约 1.2G，脚本可重新下载或使用本机原目录中的镜像。
- `keys/sysmon_vm_ed25519` 私钥没有打包；需要重新运行 `scripts/create_lab_ssh_key.sh` 生成。
- 桌面说明 `06_desktop_guides/15个虚拟机创建依据与模拟场景说明.html` 解释了 15 台 VM 的角色和模拟场景。

## 提交材料

如果要直接拿去参赛提交，优先看：

```text
技术架构与实现说明.html
05_submission_materials/submission/README.md
01_source/rust-sysmonitor-ai/docs/final_design_document.md
01_source/rust-sysmonitor-ai/docs/final_validation_report.md
01_source/rust-sysmonitor-ai/docs/score_mapping_table.md
01_source/rust-sysmonitor-ai/docs/final_demo_script.md
01_source/rust-sysmonitor-ai/docs/submission_checklist.md
```

已有阶段归档在 `08_release_archives/`，其中最终归档已按当前整理包源码刷新：

```text
rust-sysmonitor-ai-source-final.tar.gz
rust-sysmonitor-ai-final-evidence.tar.gz
rust-sysmonitor-ai-submission-final.tar.gz
```

注意：这个整理包中的 `01_source/rust-sysmonitor-ai/` 是最新工作区状态，包含 2026-05-18 晚上针对主机 uptime 列、Heartbeat、Host API 的修改；最终源码归档已同步为这版内容。

## 演示建议顺序

1. 打开 `06_desktop_guides/比赛题目7.html` 说明题目背景。
2. 运行 `cargo test` 证明工程可构建、可验证。
3. 启动 Controller，打开 `/control-center`。
4. 启动一个本地 Agent，确认主机列表出现并持续刷新。
5. 打开 AI 问答页，提问“当前集群总体状态如何？”展示 Agent Trace、Tool Calls、Evidence 和 Safety Notes。
6. 用 `02_test_lab/test-lab/scripts/` 或轻量负载演示台触发负载变化。
7. 展示 `docs/final_design_document.md`、`docs/score_mapping_table.md` 和 `final-evidence/`。

## 敏感信息与排除项

未打包以下内容：

- `target/`：Rust 构建产物，约 3.4G，可由 `cargo build` 重建
- `multi-host-lab/images/`：VM cloud image，约 1.2G，可重新下载
- VM 私钥、`.env`、Codex SQLite 日志、原始聊天记录、shell 快照
- Python `__pycache__`、运行 pid/log 缓存
- 桌面教程副本中的示例明文密码已替换为“请填写实际密码”

原因是这些内容不是源码交付核心，且部分可能包含凭据、口令、token、登录方式或本机状态。
