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
| 指标监控 | `GET /api/hosts` 映射到 Claude Design 指标视图；缺失瞬时指标用明确 fallback 派生值 |
| 处置建议 | `POST /api/demo/remediate-dry-run`，live incidents 映射为 dry-run plans |
| 远程任务 | `GET /api/tasks?limit=50` |
| 审计日志 | `GET /api/audit?limit=50` |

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
- 不调用外部 LLM，不接入 Claude Agent SDK。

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
6. 移除用户可见的 Web SSH / 任意命令 / Danger Mode 表达，保留 safe dry-run 和 allowlist 主线。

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
```

## 9. Known Limits

- Claude Design 原型不是工程化 npm 项目，因此本次使用静态化方式集成。
- 指标页面如果后端没有 per-host 最新指标 snapshot，会基于 host/event 信息显示可解释 fallback。
- 复杂分布式部署平台、Web terminal、Danger Mode 和外部 LLM 均不属于本次比赛主线。
