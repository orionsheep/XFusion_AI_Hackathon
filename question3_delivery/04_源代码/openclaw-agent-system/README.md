# OpenClaw 工控板 AI Agent 快速演示包

这是赛题三的 OpenClaw 工控板 AI Agent。项目用 **TypeScript/Node.js** 实现真实 LLM 生成 `generated/current_task.ts`、白名单校验、缓存复用、编译执行、JHB100 remote 硬件控制、后端语音转写、LLM health、日志追踪和 HTML 证据报告。

当前主线已经通过 **JHB100 remote** 执行：OpenClaw/Node 后端通过 SSH 把任务放到 JHB100 上运行，再由 JHB100 的 RS485 串口控制 WS105/WS115 温湿度传感器和 YX75R-RYG 三色声光报警器。`SIM` 仅用于离线自检。

## 1. 快速自检与环境

```bash
cd /Users/mychanging/Desktop/xfusion比赛/第三题/openclaw-agent-system
npm install
npm run llm:health
npm test
npm run demo -- --port SIM --clear-log
npm run export-history
```

LLM 和语音配置见 `.env.example`。核心变量是 `LLM_BASE_URL`、`LLM_API_KEY`、`LLM_MODEL`；后端语音转写已按硅基流动 OpenAI-compatible API 接入，使用 `SILICONFLOW_API_KEY`、`VOICE_BASE_URL=https://api.siliconflow.cn/v1`、`VOICE_MODEL=FunAudioLLM/SenseVoiceSmall`。浏览器录音会先转成 16kHz mono WAV 再上传；只有确认网关要求原始音频时才设置 `VOICE_TRANSCODE_WAV=0`。空文本时会用 `VOICE_FALLBACK_MODEL=TeleAI/TeleSpeechASR` 重试。如果确实要复用某个支持 `/audio/transcriptions` 的 LLM 网关，可显式设置 `VOICE_REUSE_LLM=1`。

`npm run export-history` 默认把 HTML 报告写到：

```text
/Users/mychanging/Desktop/HTML报告/xfusion-q3-real-hardware-history.html
```

目录不存在时会自动创建。

`SIM` 是离线仿真，不需要硬件。真实硬件优先使用 JHB100 remote：

```bash
npm run board -- --host 192.168.1.101 --user root
npm run openclaw:chat -- --hardware remote --instruction "读取当前温湿度"
```

## 2. OpenClaw 里怎么用

1. 用 OpenClaw 打开 `/Users/mychanging/Desktop/xfusion比赛/第三题/openclaw-agent-system`。
2. 确认 workspace skill：`skills/industrial-control-board/SKILL.md`。
3. 在 Chat 中自然语言发送：
   - `读取当前温湿度`
   - `三色灯变红`
   - `绿色闪烁 5 次`
   - `温度超过 25°C 时三色灯变红并报警，否则变绿`
4. 要求 OpenClaw 按 skill 工作流生成或修复 `generated/current_task.ts`，并通过 `scripts/run_agent_task.ts` 记录编译、执行和结果。

Web 对话服务：

```bash
npm run openclaw:web -- --hardware remote --port 8787
```

Web 后端提供 LLM health 和语音转写接口；语音按钮上传音频后由后端调用硅基流动 `/audio/transcriptions` 完成转写，再自动把文本命令送入 Agent。

## 3. 常用 CLI

真实 LLM 生成 `generated/current_task.ts`。生成文件是通用 CLI 入口，会继续按后续自然语言路由参数执行不同硬件任务；`openclaw:chat` 会优先复用已经由 LLM 生成并通过白名单校验的入口，保证现场响应速度：

```bash
npm run codegen -- --instruction "读取当前温湿度" --hardware remote
npm run codegen -- --instruction "绿色闪烁 5 次" --hardware remote
npm run llm:health
```

通过 OpenClaw Agent 生成、编译、串行执行并记录日志：

```bash
npm run openclaw:chat -- --hardware remote --instruction "读取当前温湿度"
npm run openclaw:chat -- --hardware remote --instruction "三色灯变红"
npm run openclaw:chat -- --hardware remote --instruction "温度超过 25°C 时红灯报警，否则绿灯"
```

直接运行已生成任务，适合本地或 SIM 排障：

```bash
npm run agent -- read --port SIM --baud 9600 --sensor-addr AUTO
npm run agent -- light --port SIM --baud 9600 --color red --mode steady
npm run agent -- link --port SIM --threshold 25 --above red --else green --alarm true --once
```

所有 OpenClaw/runner 执行都会写入 `logs/dialogue.jsonl`。导出可视化记录：

```bash
npm run export-history
npm run dialogue:evidence
```

默认输出在 `/Users/mychanging/Desktop/HTML报告/`。

提交用对话证据优先查看 `logs/dialogue_evidence.json`：它是标准 JSON，显式汇总对话数量、35 条完整链路样例、AI 生成代码证明，以及自主调试/自动恢复记录。原始审计日志仍保留在 `logs/dialogue.jsonl`。

## 4. 硬件接线

温湿度传感器 WS105/WS115：

- 红线接 VIN/VCC，黑线接 GND，黄线接 485A，白线接 485B。
- RS485 Modbus RTU，9600，8N1。
- 地址使用 `AUTO` 扫描；现场默认命中 `0x01`，保留 `0x11` 兼容旧配置。

三色声光报警器 YX75R-RYG：

- 单独接 DC 6-30V 电源。
- RS485 线接 JHB100 对应串口的 A/B；无响应时先交换 A/B。
- 控制地址默认用广播 `0xFF`，寄存器 `0x00C2`。
- 红常亮帧：`FF 06 00 C2 00 11 FD E4`；关灯帧：`FF 06 00 C2 00 60 3D C0`。

现场最稳顺序：先只接三色灯并跑红/绿/黄/关，再只接温湿度读数；联动时按当前 JHB100 默认拓扑使用传感器 `/dev/ttyUSB1`、三色灯 `/dev/ttyUSB0`。

## 5. JHB100 remote 执行

板子接网线后，先确认网络和 SSH：

```bash
npm run board -- --host 192.168.1.101 --user root
```

当前真实硬件模式默认拓扑：

- 传感器：JHB100 `/dev/ttyUSB1`，Modbus 地址 `0x01`。
- 三色灯：JHB100 `/dev/ttyUSB0`，Modbus 地址 `0x01`。
- OpenClaw Agent 直接调用已编译的 remote runner 上传并远程执行生成代码；`npm run remote` 保留给手动排障。

远程执行示例：

```bash
npm run remote -- --host 192.168.1.101 --user root -- read --port /dev/ttyUSB1 --baud 9600 --sensor-addr AUTO
npm run remote -- --host 192.168.1.101 --user root -- light --port /dev/ttyUSB0 --baud 9600 --color red --mode steady --light-addr 0x01
npm run remote -- --host 192.168.1.101 --user root -- link --sensor-port /dev/ttyUSB1 --light-port /dev/ttyUSB0 --threshold 25 --above red --else green --alarm true --once
```

更详细的现场步骤见 `docs/field-hardware-runbook.md`。

## 6. 可靠性与交付

- 硬件串行锁：`openclaw:chat` 和 `runner` 会通过 `.openclaw-industrial-hardware.lock` 避免多个硬件命令并发抢串口；必要时可用 `OPENCLAW_HARDWARE_LOCK_PATH` 指定锁目录。
- Codegen 缓存：`openclaw:chat` 默认复用已校验的 LLM 生成入口；需要强制重新生成时可直接运行 `npm run codegen -- --instruction "..." --hardware remote`。
- 自动恢复：串口占用、CRC 瞬态错误、无响应、JHB100 SSH 瞬态失败会记录 `recovery_start` 并自动重试一次。
- 健康检查：`npm run llm:health` 同时检查 LLM 配置和硅基流动语音配置；Web 端也提供 `/api/llm/health`。语音识别诊断写入 `logs/voice_transcribe.jsonl`，只记录字节数、MIME、文件名、模型和错误分类，不保存音频内容。
- 交付打包：`npm run package-submission` 输出 `dist/submission_source.zip`，会先生成 `logs/dialogue_evidence.json`，再打包 skill、硬件配置、TypeScript 源码、测试、文档、日志和 npm 配置。

## 7. 现场视频建议

录屏显示 OpenClaw Chat、终端 JSON 输出和 `logs/dialogue.jsonl`；手机摄像头拍到传感器屏幕与三色灯。顺序：读温湿度、红灯、绿灯闪烁 5 次、黄灯、阈值联动、评委自由指令。阈值可设成当前温度上下 1°C，方便立刻触发两种分支。
