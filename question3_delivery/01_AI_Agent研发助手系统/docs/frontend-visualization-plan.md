# OpenClaw 官方前端改造与开源方案对比

## 1. 结论

本项目建议选择“基于 OpenClaw 官方 Control UI 做工控板行业化扩展”的路线。

核心原因：

- 赛题明确要求构建“基于 OpenClaw 的 AI Agent 系统”，官方 Control UI 与 Gateway、Chat、Session、Cron、Skills、Nodes、设备鉴权天然一致。
- 工控板任务需要展示“自然语言指令 -> AI 分析 -> 代码生成/编译 -> 硬件执行 -> JSON 结果 -> 历史记录”的闭环，官方前端最适合作为统一入口。
- 与 Langfuse、Phoenix 等通用 LLMOps 平台相比，官方前端改造更贴近现场验收，不需要额外部署观测后端。

推荐实现方式：

1. 在 OpenClaw 官方 Control UI 中新增 `Industrial Board` 页面或面板。
2. 复用 Gateway WebSocket/HTTP 鉴权与 Chat 事件流。
3. 接入本项目已有命令：
   - `npm run openclaw:chat -- --hardware remote --instruction "..."`
   - `npm run export-history`
   - `logs/dialogue.jsonl`
   - `config/hardware.json`
4. 在页面中展示温湿度、三色灯状态、执行阶段时间线、最近 JSON 结果和历史记录。

## 2. 官方前端改造目标

### 必须展示

- 自然语言输入框：支持“读取当前温湿度”“三色灯变红”“绿色闪烁 5 次”“温度超过 25°C 时红灯报警，否则绿灯”等指令。
- 执行链路时间线：`instruction_received`、`ai_analysis`、`compile_start`、`compile_ok`、`execution_start`、`execution_result`。
- 当前温湿度卡片：显示 `temperature_c`、`humidity_rh`、读取端口、Modbus 地址、更新时间。
- 三色灯状态卡片：显示红/黄/绿/关、常亮/闪烁/爆闪、执行次数、回包帧。
- 联动逻辑结果：显示阈值、实际温度、触发颜色、是否报警。
- 历史记录入口：可打开或导出 HTML/JSONL 记录，证明对话不少于 30 条。

### 加分展示

- 硬件拓扑图：JHB100、温湿度传感器、三色灯、RS485、OpenClaw Gateway。
- 稳定性面板：最近 3 次读取/灯控是否成功、平均耗时是否小于 10 秒。
- 异常恢复面板：展示失败端口、无响应、CRC 错误、SSH 鉴权失败等诊断建议。
- 源码证据面板：展示 `generated/current_task.ts` 的生成时间、编译结果、测试结果。

## 3. 与其他开源方案对比

| 方案 | 适配度 | 优点 | 缺点 | 适合本项目的用法 |
| --- | --- | --- | --- | --- |
| OpenClaw 官方 Control UI | 最高 | 原生接 Gateway、Chat、Session、Skills、Cron、Nodes；最符合赛题“基于 OpenClaw”要求 | 需要理解官方前端构建与鉴权；直接 fork 有集成风险 | 作为主方案，新增工控板可视化页 |
| ClawPort | 高 | 已经是 OpenClaw 生态的 agent command center，有 org map、chat、kanban、cron、cost、memory browser | 偏 Claude Code/agent team 管理，不是工控硬件验收场景 | 借鉴信息架构和视觉布局 |
| React Flow | 高 | 非常适合做 agent 拓扑、任务 DAG、硬件拓扑、执行链路图 | 只是组件库，不提供后端和数据模型 | 嵌入官方前端，用于硬件拓扑与执行流程图 |
| AgentPrism | 中高 | 专门展示 AI agent trace，支持 OpenTelemetry / Langfuse 数据 | 需要把 OpenClaw 事件转成 trace/span 数据 | 用于单次任务的 trace 时间线 |
| Apache ECharts | 中高 | 成熟图表库，适合温湿度曲线、耗时、成功率、成本 | 只解决图表，不解决 agent 交互 | 用于历史数据和稳定性图表 |
| Langfuse | 中 | LLM tracing、prompt、eval、dataset 很强，自托管成熟 | 部署较重，现场验收链路变长；不是 OpenClaw 原生 UI | 作为生产级观测备选，不作为比赛主入口 |
| Arize Phoenix | 中 | 开源 AI observability/evaluation，OpenTelemetry 友好 | 更偏实验、评估、排障平台 | 可作为后续观测方案 |
| Laminar | 中 | 面向 AI agents 的 tracing、eval、SQL dashboard | 需要单独部署并接入 SDK/OTLP | 可作为长期运维平台 |
| LangGraph Studio | 低到中 | Agent 图可视化和调试能力强 | 主要服务 LangGraph Server API，与 OpenClaw 数据模型不一致 | 不建议作为主方案，只参考交互 |

## 4. 推荐技术组合

官方 Control UI 页面内部可使用：

- React Flow：硬件拓扑图、Agent 工作流图、Cron/任务 DAG。
- AgentPrism 或自研 timeline：展示单条指令的运行阶段和工具调用。
- ECharts：温湿度历史曲线、响应耗时、成功率、执行次数。
- Monaco/JSON viewer：展示原始 `execution_result`、Modbus 帧、错误信息。

数据来源：

- Gateway Chat / Agent 事件流。
- `logs/dialogue.jsonl`。
- `config/hardware.json`。
- `generated/current_task.ts`。
- `npm test`、`npm run demo`、`npm run export-history` 的输出。

## 5. 页面结构建议

```text
OpenClaw Control UI
└── Industrial Board
    ├── Command Bar
    │   ├── 自然语言输入
    │   └── 快捷指令：读温湿度 / 红灯 / 绿闪5次 / 黄灯 / 联动 / 关灯
    ├── Live Status
    │   ├── 温湿度卡片
    │   ├── 三色灯状态卡片
    │   └── JHB100 / Gateway / 串口状态
    ├── Execution Timeline
    │   └── 指令、AI分析、编译、执行、结果
    ├── Hardware Graph
    │   └── OpenClaw -> Gateway -> JHB100 -> RS485 -> Sensor/Light
    ├── Evidence
    │   ├── dialogue.jsonl 条数
    │   ├── 最近一次 generated/current_task.ts
    │   ├── npm test 结果
    │   └── 导出 HTML / ZIP
    └── Raw Result
        └── JSON 输出、Modbus 帧、错误诊断
```

## 6. 实施路线

### 第一阶段：比赛可交付

- 保留当前 `scripts/openclaw_server.ts` 作为兜底 Web 面板。
- 在文档和答辩中说明它是“OpenClaw Control UI 工控扩展的轻量实现”。
- 补齐系统设计、对话记录、自主修复记录、演示视频和提交包。

### 第二阶段：官方前端源码改造

- 拉取 OpenClaw 官方仓库。
- 定位官方 `ui/` 或 `dist/control-ui` 构建入口。
- 新增 `Industrial Board` 页面。
- 通过 Gateway WebSocket/HTTP 或本项目 adapter 调用工控 Agent。
- 执行官方 UI 构建命令并由 Gateway 服务。

### 第三阶段：生产级观测

- 将 `logs/dialogue.jsonl` 映射成 trace/span。
- 可选接入 OpenTelemetry。
- 根据需要接 Langfuse、Phoenix 或 Laminar。

## 7. 答辩表达

可以这样解释：

> 我们没有选择完全独立的 Web 页面作为主方案，而是将工控板能力设计为 OpenClaw 官方 Control UI 的行业化扩展。这样可以复用 OpenClaw 的 Gateway、Chat、Session、Skill、Cron、设备鉴权和日志体系；同时针对工业控制板增加温湿度状态、三色灯状态、执行链路时间线、硬件拓扑和证据导出。相比 Langfuse、Phoenix 等通用 LLMOps 平台，这条路线更贴合赛题现场验收；相比 ClawPort，它更专注工业硬件控制闭环。

