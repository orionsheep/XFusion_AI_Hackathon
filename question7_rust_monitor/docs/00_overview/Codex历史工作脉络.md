# Codex 历史工作脉络

已参考本机 `~/.codex/history.jsonl` 和两天内文件修改记录。原始聊天记录没有放入交付包，因为里面包含登录方式、密码、token、公网主机信息等敏感内容。

## 时间线

| 时间 | 阶段 | 产物 |
|---|---|---|
| 2026-05-17 13:40-14:35 | 阶段 1：拉取并分析 C 版 sysmonitor | `04_original_c_baseline/sysmonitor/`、`baseline_logs/`、C 到 Rust 映射文档 |
| 2026-05-17 14:45-15:22 | 阶段 2：创建 Rust 工程骨架 | `Cargo.toml`、`src/`、`config/`、`systemd/`、`stage2` 归档 |
| 2026-05-17 15:37-15:42 | 阶段 3A：基础资源采集 | CPU、Memory、Disk、Inode collector |
| 2026-05-17 16:03-16:16 | 阶段 3B：进程类采集和异常场景 | Process、FD、Zombie、测试脚本、fixtures |
| 2026-05-17 16:50-16:53 | 阶段 3C：事件和扩展采集 | File Event、Network、I/O Delay、Custom collector |
| 2026-05-17 17:42-17:48 | 阶段 4：AI 处置闭环 | AI-lite、remediation dry-run、allowlist、解释性报告 |
| 2026-05-17 18:38-18:56 | 阶段 5：Controller/Dashboard/Agent Fleet | Controller API、Dashboard、Agent 上传、Fleet 脚本 |
| 2026-05-17 20:24-20:25 | 阶段 5.5：15VM 部署验证 | 15VM fleet evidence、部署文档 |
| 2026-05-17 21:24-22:38 | 阶段 6：最终评分对齐 | final docs、final validation、submission 目录、release archives |
| 2026-05-18 13:00-15:30 | 控制中心真实数据联动 | Control Center 接入真实 API、主机/事件/指标实时刷新 |
| 2026-05-18 16:00-21:00 | AI Chat 升级 | 模型 API、fallback、Agent Trace、Tool Calls、Evidence、Markdown 渲染 |
| 2026-05-18 18:50-23:31 | VM/VPS 用户教程 | 桌面 HTML 教程、安装方案、公网 VPS 接入说明 |
| 2026-05-18 21:00-22:34 | 轻量负载演示台 | `02_test_lab/test-lab/fleet-load-demo/`、本地端口转发脚本 |
| 2026-05-18 晚 | 主机列表 uptime 需求 | 最新工作区包含 heartbeat/API/前端主机列表 uptime 字段改动 |

## 历史记录提取出的关键需求

- 所有监控和展示必须尽量读取真实数据，不能靠假前端数据撑演示。
- AI 问答需要像 Agent 系统一样展示推理轨迹、工具调用、证据和安全说明。
- AI 页面需要支持对话式追问，并把输出 Markdown 渲染出来。
- 15VM 和新增公网 VPS 接入不能互相破坏，连接方式需要可复制。
- 轻量负载工具必须可控，不能把宿主机或 VM 压死。
- 主机列表需要展示服务器正常运行时间。

## 最新工作区状态

`01_source/rust-sysmonitor-ai/` 来自当前工作区，不只是旧 final tar.gz。整理前检测到 9 个未提交文件变更，主要集中在：

```text
src/agent/heartbeat.rs
src/controller/api.rs
src/controller/host_registry.rs
src/controller/models.rs
src/controller/state.rs
src/controller/static/control-center/assets/control_center_app.js
src/controller/static/control-center/source/api-data.jsx
src/controller/static/control-center/source/data.js
src/controller/static/control-center/source/page-hosts.jsx
```

这些变更已随当前文件状态复制进整理包，并且已通过 `cargo fmt --check && cargo build && cargo test`。
