# OpenClaw 官方 Control UI 改造说明

## 源码来源

本项目已将 OpenClaw 官方开源 Control UI 源码接入到：

`vendor/openclaw/ui`

官方完整源码已下载到：

`vendor/openclaw-official/main`

当前可演示 UI 目录 `vendor/openclaw/ui` 已从 `vendor/openclaw-official/main/ui` 重新同步，再叠加工控板页面。该 UI 使用 Vite + Lit 构建，入口为 `vendor/openclaw/ui/src/main.ts`，页面组件为 `vendor/openclaw/ui/src/industrial-board-app.ts`。构建产物输出到 `vendor/openclaw/dist/control-ui`，由当前项目的 `scripts/openclaw_server.ts` 静态托管。

## 前端技术栈

- Vite：前端构建与本地开发。
- Lit：Web Component 页面组件。
- OpenClaw 官方样式体系：复用 `src/styles.css`、`base.css`、`layout.css`、`components.css` 等全局 token 和控制台风格。
- 当前项目 HTTP 网关：`npm run openclaw:web` 暴露 `/api/chat`、`/api/status`、`/api/history`、`/api/evidence`、`/api/source/current_task`。

## 页面能力

Industrial Board 控制台聚合展示：

- 自然语言指令输入。
- 温度、湿度、三色灯、警报状态。
- instruction_received、ai_analysis、compile_start、compile_ok/compile_failed、execution_start、execution_result 执行链路时间线。
- OpenClaw -> Gateway -> JHB100 -> RS485 -> 温湿度传感器/三色灯拓扑。
- 最近 JSON 执行结果。
- `logs/dialogue.jsonl` 历史记录。
- `generated/current_task.ts` 代码证据入口。
- 串口无响应、CRC 错误、SSH 鉴权失败、A/B 接反、传感器地址不确定等诊断提示。
- OpenClaw 工具清单和附件资源索引：`openclaw/tools.catalog.json`、`openclaw/resources/attachment-index.json`。
- 固定全屏控制台布局：body 不滚动，左侧栏、Chat、时间线、证据区均为模块内滚动。
- 可拖拽面板：左侧栏、右侧证据区、Chat 高度可拖动；尺寸保存到 localStorage，双击分隔条恢复默认。

## OpenClaw 工具导入

从 `exported_software_attachments` 导出的全部附件已导入到：

`openclaw/resources/software_attachments`

并生成资源索引：

`openclaw/resources/attachment-index.json`

OpenClaw 可发现的工具清单：

`openclaw/tools.catalog.json`

当前工具分三组：

- 工业控制执行工具：读取温湿度、设置三色灯、闪烁三色灯、触发警报、温度阈值联动。
- 诊断与证据工具：JHB100 诊断、串口诊断、导出执行历史。
- 附件资料检索工具：硬件知识检索、打开 JHB100 PDF/接线图/传感器图集/三色灯图集/外部调试工具包。

注意：MobaXterm 和 SSCOM 是 Windows 外部调试工具包，在当前 Mac/OpenClaw 工作区中作为可追溯资源导入，不作为 Mac 本地可执行控制工具。

## 数据链路

1. Web Chat 调用 `/api/chat`。
2. `scripts/openclaw_server.ts` 读取后端环境变量中的 OpenAI-compatible LLM 配置。
3. 明确硬件指令由 OpenClaw Agent fast path 直接决策并执行，例如读取温湿度、灯控、独立蜂鸣/声警报、温度联动；普通咨询问题走 LLM 问答。
4. 后端执行 `dist-js/scripts/openclaw_agent.js`，并由 `scripts/run_agent_task.ts` 记录 dialogue.jsonl、编译 `generated/current_task.ts`、执行真实/模拟硬件工具。
5. 工具执行结果再交给 LLM 生成最终回复；如果 LLM 缺配置，`/api/chat` 返回明确错误，不会伪装成功。
6. Web UI 通过 `/api/status` 读取最新状态、时间线、历史和证据。

## LLM 配置

API Key 只从后端环境变量读取，前端不会接触密钥，源码不会写死密钥。比赛 PDF 中的 OpenAI-compatible 接口配置如下：

```bash
export LLM_PROVIDER=openai_compatible
export LLM_BASE_URL=http://218.28.9.108:50053/v1
export LLM_API_KEY=<你的比赛 API Key>
export LLM_MODEL=kimi-k2.6
export LLM_TIMEOUT_MS=12000
```

也可以参考项目根目录 `.env.example`。当前实现不会自动读取 `.env` 文件；现场运行时需要在启动命令所在 shell 中导出这些变量。

## 启动方式

首次运行：

```bash
npm install
npm run openclaw:ui:install
npm run openclaw:ui:build
npm run openclaw:web -- --hardware sim
```

真实硬件模式：

```bash
export LLM_PROVIDER=openai_compatible
export LLM_BASE_URL=http://218.28.9.108:50053/v1
export LLM_API_KEY=<你的比赛 API Key>
export LLM_MODEL=kimi-k2.6
npm run openclaw:web -- --hardware remote
```

如已构建 UI，也可以只运行：

```bash
npm run openclaw:web
```

## 验收指令

- `读取当前温湿度`
- `三色灯变红`
- `绿色闪烁 5 次`
- `温度超过 25°C 时三色灯变红并触发警报，否则变绿`

这些指令会通过 Web Chat 进入 Agent，并在页面中同步显示执行结果、耗时、硬件状态、时间线和日志证据。
