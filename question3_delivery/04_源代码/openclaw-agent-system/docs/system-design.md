# 系统设计文档：OpenClaw 工控板 AI Agent

## 1. System Prompt / Skill / Codegen

项目使用 OpenClaw workspace skill 作为 Agent 的硬件知识和执行规范载体：`skills/industrial-control-board/SKILL.md`。

核心约束：

- 参赛者只通过自然语言下达任务。
- 真实 LLM 通过 `npm run codegen` 生成 `generated/current_task.ts`，并保留原始指令、模型和任务意图元数据。
- 生成文件是通用 CLI 入口；OpenClaw Agent 会优先复用已经由 LLM 生成并通过白名单校验的入口，再按当前自然语言指令传入路由参数，从而兼顾“AI 生成代码证据”和秒级硬件响应。
- 每次硬件执行都通过 OpenClaw Agent/runner 编译、运行、解析 JSON、记录日志。
- 硬件串行锁保证同一时间只有一个任务占用串口或 JHB100 remote 通道。
- 失败时根据 TypeScript 编译错误、stderr 或硬件响应自动修复生成代码；串口占用、CRC、无响应、SSH 瞬态失败会自动重试一次。
- 后端提供 LLM health 和硅基流动语音转写能力，便于 Web 对话验收。

## 2. 工控板与外设

控制板：JHB100。当前主链路已经通过 JHB100 remote 执行：OpenClaw/Node 后端经 SSH 调用 JHB100，JHB100 再通过 RS485/Modbus 控制外设。

温湿度传感器：WS105/WS115，JHB100 `/dev/ttyUSB1`，RS485 Modbus RTU，9600，8N1。现场地址 `0x01`，保留 `AUTO` 扫描。接线：红 VIN，黑 GND，黄 485A，白 485B。

三色声光报警器：YX75R-RYG，JHB100 `/dev/ttyUSB0`，RS485 Modbus RTU，9600，8N1。默认地址 `0x01`，广播地址 `0xFF` 可用于写入。接线：DC 6-30V 供电，RS485 A/B 接 JHB100 对应串口。

## 3. 工作流程

```mermaid
flowchart LR
  U["自然语言/语音指令"] --> C["OpenClaw Chat / Web 后端"]
  C --> H0["LLM health / 路由"]
  H0 --> G["真实 LLM 生成/修复或复用已校验 current_task.ts"]
  G --> V["npm run build"]
  V --> LK["硬件串行锁"]
  LK --> R["runner 或 JHB100 remote 执行"]
  R --> H["JHB100 -> RS485 / Modbus RTU 硬件"]
  H --> J["JSON 结果"]
  R --> A["自动恢复/重试"]
  A --> R
  J --> LOG["logs/dialogue.jsonl"]
  J --> E["HTML 报告"]
  J --> C
```

执行闭环：

1. 理解任务：读取、灯控或联动。
2. LLM 生成 TypeScript：`npm run codegen -- --instruction "..." --hardware remote` 写入 `generated/current_task.ts`；端到端 Chat 可复用已校验入口以保证响应速度。
3. 静态校验和编译：限制导入白名单，执行 `npm run build`，失败则带错误上下文让 LLM 修复。
4. 硬件执行：remote 模式经 JHB100 控制真实串口；`SIM` 只用于离线自检。
5. 串行与恢复：硬件锁记录 wait/acquired/released；可恢复失败自动重试并写入日志。
6. 结果展示：Chat/终端显示 JSON，历史记录默认导出到 `/Users/mychanging/Desktop/HTML报告/`。

## 4. 交付物对应

- AI Agent 研发助手系统：OpenClaw workspace skill + LLM codegen + `generated/current_task.ts` + TypeScript 执行工具。
- 对话记录：`logs/dialogue.jsonl`，可导出 `/Users/mychanging/Desktop/HTML报告/xfusion-q3-real-hardware-history.html`。
- 系统设计文档：本文档。
- 源码：运行 `npm run package-submission` 得到 `dist/submission_source.zip`。
- 演示视频：按 README 六步录屏和硬件实拍。
- 额外功能：历史 HTML 看板、SIM 仿真、JHB100 remote、硬件串行锁、自动恢复、后端语音、LLM health、串口诊断、自动打包。

## 5. 新增命令与接口

- `npm run codegen -- --instruction "读取当前温湿度" --hardware remote`：调用真实 LLM 生成并编译 `generated/current_task.ts`。
- `npm run codegen -- --instruction "绿色闪烁 5 次" --hardware remote --reuse-existing`：复用已校验的 LLM 生成入口，适合现场快速验收链路。
- `npm run llm:health`：检查 LLM 连通性，并输出硅基流动语音配置状态。
- `npm run openclaw:chat -- --hardware remote --instruction "三色灯变红"`：端到端执行真实硬件任务。
- `npm run openclaw:web -- --hardware remote --port 8787`：启动 Web 对话，包含 `/api/llm/health` 和 `/api/voice/transcribe`。
- `npm run export-history`：默认导出 HTML 报告到 `/Users/mychanging/Desktop/HTML报告/`。

## 6. 常见问题与处理

- LLM 未配置：检查 `.env` 中 `LLM_BASE_URL`、`LLM_API_KEY`、`LLM_MODEL`，再跑 `npm run llm:health`。
- 语音不可用：检查 `SILICONFLOW_API_KEY`、`VOICE_BASE_URL`、`VOICE_MODEL`；默认模型为 `FunAudioLLM/SenseVoiceSmall`，浏览器录音默认先转成 16kHz mono WAV，空文本时用 `VOICE_FALLBACK_MODEL=TeleAI/TeleSpeechASR` 重试。只有确认网关要求原始音频时才设置 `VOICE_TRANSCODE_WAV=0`；只有确认网关支持 `/audio/transcriptions` 时才设置 `VOICE_REUSE_LLM=1` 复用 LLM 网关。
- 无串口响应：检查 JHB100 `/dev/ttyUSB0`/`/dev/ttyUSB1`、A/B 线、供电、串口占用；用 `npm run serial` 列出候选口。
- CRC 错误：Modbus CRC 低字节在前，高字节在后；测试锁定了样例帧。
- 传感器地址不确定：`AUTO` 会扫描常用地址，并尝试功能码 `0x03`/`0x04`。
- 并发抢硬件：检查日志中的 `hardware_lock_wait`；默认锁目录在项目根下，可用 `OPENCLAW_HARDWARE_LOCK_PATH` 覆盖。
- 瞬态失败：runner 会对串口占用、CRC、无响应、SSH 问题自动重试一次；若仍失败再检查供电、线序和网络。
- 没硬件无法提前验证：使用 `--hardware sim` 或 `--port SIM` 生成同样格式的 JSON 和日志。
