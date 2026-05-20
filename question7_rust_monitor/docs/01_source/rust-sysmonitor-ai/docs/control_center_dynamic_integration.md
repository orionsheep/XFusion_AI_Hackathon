# Control Center Dynamic Integration

## Frontend Audit

当前 Rust Controller 实际服务的 Claude Design 前端文件位于：

```text
src/controller/static/control-center/index.html
src/controller/static/control-center/assets/control_center_app.js
src/controller/static/control-center/assets/styles.css
src/controller/static/control-center/source/
```

源文件审查命令：

```bash
find src -maxdepth 6 -type f \( -name "*.html" -o -name "*.js" -o -name "*.css" -o -name "*.tsx" -o -name "*.jsx" \) | sort
grep -R "Rust SysMonitor AI Fleet Control Center\|集群总览\|主机列表\|事件中心\|AI 分析\|处置建议\|远程任务\|审计日志" -n src | head -n 100
grep -R "fetch(\|axios\|XMLHttpRequest\|/api/" -n src/controller/static src 2>/dev/null | head -n 200
```

审查结论：

- `/control-center` 对应 `src/controller/static/control-center/index.html`。
- 前端源码是 Claude Design React JSX handoff，保留在 `source/*.jsx`。
- Rust 实际服务的是预编译后的 `assets/control_center_app.js`。
- 当前 bundle 包含集群总览、主机列表、事件中心、指标监控、AI 分析、AI 问答、处置建议、远程任务、审计日志、设置。

## API Mapping

| 前端区域 | API |
|---|---|
| Fleet Overview | `GET /api/fleet/summary`，`GET /api/hosts` |
| Host Table | `GET /api/hosts` |
| Recent Events | `GET /api/events?limit=100` |
| Incidents / AI 分析 | `GET /api/incidents`，`POST /api/demo/generate-ai-report`，`POST /api/demo/explain` |
| Remediation | `POST /api/demo/remediate-dry-run` |
| Safe Fault Injection | `POST /api/demo/trigger/file-event`，`cpu-stress`，`custom-fail`，`custom-recover` |
| AI 问答 | `POST /api/ai-chat` |

如果 18080 本地 Controller 没有 agent 数据，前端通过固定 adapter 调用：

```text
/api/control-center/live/fleet/summary
/api/control-center/live/hosts
/api/control-center/live/events
/api/control-center/live/incidents
```

这些路由只代理到固定的 15 VM Controller：`http://192.168.150.10:8080`，不是任意代理。

## Dynamic Data Fix

本次修复的关键点：

- 顶部“刷新”按钮调用真实 `sysmonRefreshControlCenterData({ manual: true })`。
- 自动刷新周期为 3 秒。
- 刷新会请求 fleet summary、hosts、events、incidents、tasks、audit。
- Last sync 使用真实刷新完成时间更新。
- “生成 AI 报告”按钮调用 `POST /api/demo/generate-ai-report`。
- 指标监控页面从最近 events 的 `metrics[]` 提取 `cpu.usage`、`memory.usage`、`disk.usage`、`iodelay.*`。
- 主机表 CPU/Memory/Disk/Inode/FD/Process/Thread/Zombie 只显示真实 event metrics；缺失时显示 `N/A`，不再按主机名生成固定假数。
- 主机 role 使用 `normalizeRole(role, hostId)`；当 live API 的 role 是 `unknown` 时，仅按 hostId pattern 分类，不新增静态主机。
- events/min 使用 `calculateEventsPerMinute(events)`，只统计最近 60 秒事件，不再展示累计 `event_count`。
- API 不可用时页面标注 `API unavailable / demo fallback`。

## AI Chat

新增页面：

```text
/control-center/ai-chat
```

前端只调用 Rust Controller：

```text
POST /api/ai-chat
```

后端从 Controller 聚合 fleet summary、hosts、recent events、incidents，并按环境变量决定是否调用 OpenAI-compatible 模型 API。没有 API Key 或模型失败时返回安全 fallback，不影响 Demo。

## Safety Boundary

- 前端不包含 API Key。
- API Key 只从服务端环境变量读取。
- 不提供 Web SSH terminal。
- 不提供任意命令输入。
- 不提供 Danger Mode。
- AI 问答只读 Controller 数据，不执行命令、不 SSH。
- 处置建议只引导 dry-run 或人工确认。

## Build Note

修改 `source/*.jsx` 后必须重新生成静态 bundle：

```bash
CC=src/controller/static/control-center
TMP=/tmp/control-center-combined.jsx
: > "$TMP"
for f in data.js api-data.jsx components.jsx shell.jsx page-fleet.jsx page-host.jsx page-hosts.jsx page-incidents.jsx page-remediation.jsx page-tasks.jsx page-audit.jsx page-metrics.jsx demo-panel.jsx page-ai-chat.jsx app.jsx; do
  printf '\n/* ===== %s ===== */\n' "$f" >> "$TMP"
  cat "$CC/source/$f" >> "$TMP"
  printf '\n' >> "$TMP"
done
/tmp/control-center-build/node_modules/.bin/babel "$TMP" --presets @babel/preset-react --out-file "$CC/assets/control_center_app.js"
cp "$CC/source/styles.css" "$CC/assets/styles.css"
node --check "$CC/assets/control_center_app.js"
```

## Known Limits

- `/api/events?limit=100` 只包含最近事件；如果最近窗口内没有 CPU 或 Disk metric，相关指标显示 `N/A`。
- 复杂部署平台仍作为 future work，不作为本次比赛主线。
