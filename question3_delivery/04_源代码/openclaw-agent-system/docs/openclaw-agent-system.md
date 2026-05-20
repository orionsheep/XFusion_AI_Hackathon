# OpenClaw Agent 系统搭建说明

本项目已经按 OpenClaw Agent 工作流组织：

- `openclaw/system-prompt.md`：评委现场对话时使用的系统提示词。
- `openclaw/agent.manifest.json`：Agent 入口、硬件配置和证据路径。
- `skills/industrial-control-board/SKILL.md`：OpenClaw workspace skill，定义硬件知识、生成代码约束和修复循环。
- `generated/current_task.ts`：AI Agent 生成的 TypeScript 控制入口。
- `scripts/openclaw_agent.ts`：自然语言到硬件任务的执行入口。
- `scripts/openclaw_server.ts`：本地 web 对话窗口。
- `scripts/run_agent_task.ts`：编译、执行、日志记录外壳。

## 启动 Web 对话窗口

```bash
npm install
export LLM_PROVIDER=openai_compatible
export LLM_BASE_URL=http://218.28.9.108:50053/v1
export LLM_API_KEY=<你的比赛 API Key>
export LLM_MODEL=kimi-k2.6
npm run openclaw:web -- --hardware remote --port 8787
```

打开：

```text
http://127.0.0.1:8787
```

## CLI 对话入口

CLI 入口 `npm run openclaw:chat` 保留 OpenClaw 工具链路，可用于单独验证硬件任务。Web Chat `/api/chat` 对明确硬件指令走 OpenClaw Agent fast path：Agent 直接解析自然语言、生成/调用硬件工具、记录执行证据，再把真实工具结果交给 LLM 生成面向用户的一句话重点回复。普通咨询问题才走 LLM 问答。LLM 未配置时，Web Chat 会明确返回未配置错误，不会伪装 Agent 成功。

真实硬件：

```bash
npm run openclaw:chat -- --hardware remote --instruction "读取当前温湿度"
npm run openclaw:chat -- --hardware remote --instruction "绿色闪烁 5 次"
npm run openclaw:chat -- --hardware remote --instruction "让警报的声音响 1 秒"
npm run openclaw:chat -- --hardware remote --instruction "温度超过 26.1°C 时红灯报警，否则绿灯"
```

离线仿真：

```bash
npm run openclaw:chat -- --hardware sim --instruction "读取当前温湿度"
```

## 真实硬件默认端口

- 传感器：`/dev/ttyUSB1`
- 三色灯：`/dev/ttyUSB0`
- 独立声警报/蜂鸣器：同属 YX75R-RYG，使用 `/dev/ttyUSB0`，声警报播放命令为 `0x0F`，停止播放为 `0x16`
- 波特率：`9600`
- 传感器地址：`AUTO`，实际命中 `0x01`
- 灯地址：`0x01`

## 验收命令

```bash
npm test
npm run openclaw:acceptance
npm run export-history -- --out /Users/mychanging/Desktop/HTML报告/xfusion-q3-real-hardware-history.html
npm run package-submission
```
