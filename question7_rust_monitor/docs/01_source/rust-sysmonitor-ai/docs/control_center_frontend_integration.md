# Control Center Frontend Integration

## 1. Frontend Source

真实 Claude Design 前端来自用户提供的桌面文件：

```text
/home/xfusion/Desktop/designhandoff.zip
```

已解压审查路径：

```text
/tmp/designhandoff_real/design_handoff
```

关键文件：

```text
design_handoff/Rust SysMonitor AI Fleet.html
design_handoff/src/app.jsx
design_handoff/src/shell.jsx
design_handoff/src/page-fleet.jsx
design_handoff/src/page-hosts.jsx
design_handoff/src/page-incidents.jsx
design_handoff/src/page-metrics.jsx
design_handoff/src/page-remediation.jsx
design_handoff/src/page-tasks.jsx
design_handoff/src/page-audit.jsx
design_handoff/src/styles.css
```

仓库搜索结果保存于：

```text
/tmp/frontend_candidates.txt
final-evidence/07_control_center/frontend_search_results.txt
```

搜索结论：Rust 工程内原本只有旧 dashboard 和之前生成的简化 Control Center；真正包含“集群总览 / 主机列表 / 事件中心 / 指标监控 / AI 分析 / 处置建议 / 远程任务 / 审计日志”的多页面 Claude Design 前端在 `designhandoff.zip` 中。

## 2. Frontend Type

`designhandoff.zip` 不是 Vite、Next.js 或 npm 项目，而是 React JSX 浏览器原型：

- 无 `package.json`。
- 原始 HTML 使用浏览器 Babel。
- 原始 HTML 依赖 Google Fonts、unpkg React、ReactDOM、Babel CDN。
- 原始 `data.js` 是 handoff fallback/mock 数据。

最终集成没有引入长期 Node 服务。处理方式：

1. 保留 Claude Design 原始 source 到 `src/controller/static/control-center/source/`。
2. 使用临时 Babel build 将 JSX 预编译为本地 JS。
3. 将 React/ReactDOM UMD runtime 复制为本地静态文件。
4. `index.html` 只加载本地 CSS/JS，不依赖外部 CDN。

## 3. Integrated Paths

最终由 Rust Controller 服务的路径：

```text
src/controller/static/control-center/index.html
src/controller/static/control-center/assets/styles.css
src/controller/static/control-center/assets/control_center_app.js
src/controller/static/control-center/vendor/react.development.js
src/controller/static/control-center/vendor/react-dom.development.js
```

Claude Design source 保留在：

```text
src/controller/static/control-center/source/
```

旧空壳页面备份：

```text
backup/empty-control-center-20260518-104619/
```

## 4. Rust Controller Routes

新 Control Center：

```text
GET /control-center
GET /control-center/
GET /control-center/fleet
GET /control-center/hosts
GET /control-center/events
GET /control-center/incidents
GET /control-center/metrics
GET /control-center/ai
GET /control-center/ai-chat
GET /control-center/remediation
GET /control-center/tasks
GET /control-center/audit
GET /control-center/settings
GET /demo
GET /demo/
```

静态资源：

```text
GET /control-center/assets/control_center_app.js
GET /control-center/assets/styles.css
GET /control-center/vendor/react.development.js
GET /control-center/vendor/react-dom.development.js
```

Legacy dashboard 保留：

```text
GET /
GET /dashboard
GET /assets/app.js
GET /assets/style.css
```

## 5. API Mapping

Control Center 默认每 3 秒刷新 Controller API。当前公网 18080 是前端演示入口，本地 18080 Controller 没有 agent 直接上报时，会自动切换到固定 live proxy，从 15 VM Controller 读取真实数据：

| 页面 | 数据来源 |
|---|---|
| 集群总览 | 优先 `GET /api/fleet/summary`、`GET /api/hosts`；为空时切到 `GET /api/control-center/live/fleet/summary`、`GET /api/control-center/live/hosts` |
| 主机列表 | `GET /api/hosts` 或 `GET /api/control-center/live/hosts` |
| 事件中心 / AI 分析 | `GET /api/incidents`、`GET /api/events?limit=100` 或 live proxy；`POST /api/demo/explain` |
| 指标监控 | `GET /api/events?limit=100` 中的 `metrics[]`，缺失指标显示 `N/A`，不再生成固定假数 |
| AI 问答 | `POST /api/ai-chat`，后端读取 Controller 数据并按环境变量决定是否调用模型 API |
| 处置建议 | `POST /api/demo/remediate-dry-run`，live incidents 映射为 dry-run plans |
| 远程任务 | `GET /api/tasks?limit=50` |
| 审计日志 | `GET /api/audit?limit=50` |

## 5.1 Live Data Display Fix

针对最终截图暴露的问题，Control Center 做了定点数据适配修复：

- `normalizeRole(role, hostId)`：优先使用真实 role；当 live hosts 返回 `unknown` 时，仅按 hostId pattern 分类，不新增假主机。
- `groupHostsByRole(hosts)`：集群拓扑和 Host Table filter 共用同一套分组。
- `HostState.latest_metrics`：Controller 在摄取事件时保存每台主机最新 CPU / Memory / Disk / FD / Zombie / Process / Thread / I/O delay 指标。
- `buildLatestMetricsByHost(events)`：当前端遇到旧 Controller 或缺失 `latest_metrics` 时，从 recent events 的真实 `metrics[]` 兜底提取。
- `/api/control-center/live/hosts`：固定 live proxy 会从 `192.168.150.10:8080/api/events` 合并最新指标到 live host 响应，保证公网 18080 Demo 展示真实 15 VM 指标。
- `calculateEventsPerMinute(events)`：只统计最近 60 秒事件，不再把累计 `event_count` 当事件速率。
- `agent_version=unknown` 且 host online 时显示 `Agent online`，避免整列 unknown。

15 VM live grouping 验证见：

```text
docs/control_center_live_data_fix.md
final-evidence/07_control_center_fix/role_grouping_validation.md
```

固定 live proxy 路由：

```text
GET /api/control-center/live/fleet/summary -> http://192.168.150.10:8080/api/fleet/summary
GET /api/control-center/live/hosts         -> http://192.168.150.10:8080/api/hosts
GET /api/control-center/live/events        -> http://192.168.150.10:8080/api/events
GET /api/control-center/live/incidents     -> http://192.168.150.10:8080/api/incidents
```

这些不是任意代理，目标 Controller 地址固定为 `192.168.150.10:8080`。如果 local API 和 live proxy 都不可用，Topbar 会标注 `API unavailable / demo fallback`，避免把 fallback 数据伪装成真实 15 VM 数据。

## 6. Demo API

页面中的“最终 Demo 验证面板”只调用固定安全 API：

```text
GET  /api/demo/status
POST /api/demo/collector/:name
POST /api/demo/explain
POST /api/demo/generate-ai-report
POST /api/demo/remediate-dry-run
POST /api/demo/trigger/file-event
POST /api/demo/trigger/cpu-stress
POST /api/demo/trigger/custom-fail
POST /api/demo/trigger/custom-recover
```

安全边界：

- 无 Web SSH terminal。
- 无任意命令输入框。
- 前端不能传入任意 host。
- trigger API 只执行服务端固定动作。
- remediation 默认 dry-run，返回 `executed=false`。
- AI-lite explain/report 不调用外部 LLM，不接入 Claude Agent SDK。
- AI 问答可选调用比赛 OpenAI-compatible 模型 API，但 API Key 只从 Rust Controller 环境变量读取，前端不可见；无 key 时返回安全 fallback。

## 7. Blank Page Root Cause And Fix

根因：

1. 之前 `/control-center` 服务的是手工简化的空壳 `index.html`、`control_center.js`、`control_center.css`。
2. 真实 Claude Design `design_handoff/src/*.jsx` 多页面应用没有进入 Rust Controller 静态目录。
3. 原 Claude Design HTML 依赖外部 CDN，不能直接作为最终 Demo 产物。
4. 缺少 `/control-center/hosts`、`/control-center/ai` 等页面路径 fallback。

修复：

1. 从 `/home/xfusion/Desktop/designhandoff.zip` 提取真实多页面 source。
2. 静态化为本地 `control_center_app.js`、`styles.css` 和本地 React runtime。
3. Rust Controller 改为服务新的 Claude Design 静态产物。
4. 新增 `/control-center/<page>` 页面路由。
5. 增加 live API adapter，使页面优先显示真实 Controller 数据。
6. 修复刷新按钮和生成 AI 报告按钮，使其真实调用 API。
7. 将主机资源指标改为优先读取 `host.latest_metrics`，再从 recent events 的 `metrics[]` 提取，缺失时显示 `N/A` / 等待采样，避免固定 mock 数值误导。
8. 修复 role unknown、拓扑分组错位和 events/min 异常大值。
9. 新增 AI 问答页面 `/control-center/ai-chat` 和后端 `/api/ai-chat`。
10. 移除用户可见的 Web SSH / 任意命令 / Danger Mode 表达，保留 safe dry-run 和 allowlist 主线。

## 8. Verification Commands

```bash
cargo fmt
cargo fmt --check
cargo build
cargo test
cargo build --release

curl -I http://127.0.0.1:18080/control-center
curl -I http://127.0.0.1:18080/control-center/hosts
curl -I http://127.0.0.1:18080/dashboard
curl -s http://127.0.0.1:18080/api/fleet/summary
curl -s http://127.0.0.1:18080/api/control-center/live/fleet/summary
curl -s http://127.0.0.1:18080/api/hosts
curl -s http://127.0.0.1:18080/api/control-center/live/hosts
curl -s "http://127.0.0.1:18080/api/events?limit=20"
curl -s "http://127.0.0.1:18080/api/control-center/live/events?limit=20"
curl -s http://127.0.0.1:18080/api/demo/status
curl -s -X POST http://127.0.0.1:18080/api/demo/generate-ai-report -H "Content-Type: application/json" -d '{}'
curl -s -X POST http://127.0.0.1:18080/api/ai-chat -H "Content-Type: application/json" -d '{"message":"当前集群风险最高的主机是哪台？","mode":"fleet"}'
```

## 9. Known Limits

- Claude Design 原型不是工程化 npm 项目，因此本次使用静态化方式集成。
- 指标页面如果 recent event 窗口内没有 per-host 最新指标 snapshot，会显示 `N/A`，不再派生固定假数。
- 复杂分布式部署平台、Web terminal、Danger Mode 和外部 LLM 均不属于本次比赛主线。
- AI 问答使用外部模型只是比赛提供的可选增强；无 API Key 时仍能以规则 fallback 演示。
