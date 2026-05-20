# XFusion AI Hackathon 2026 - 参赛项目汇总

本仓库包含 XFusion AI Hackathon 2026 全部 7 道赛题的参赛作品。

---

## 项目概览

| 赛题 | 项目名称 | 技术栈 | 描述 |
|------|----------|--------|------|
| Q1 | 招投标信息聚合工具 | Python + FastAPI | 多源招投标信息抓取、自然语言理解、Word报告生成 |
| Q2 | SafeFile Agent | Python (纯标准库) | 对话式文件整理助手，安全优先设计 |
| Q3 | OpenClaw 工控板 AI Agent | TypeScript + Node.js | 自然语言到硬件控制，Modbus/RS485 |
| Q4 | AI 智能体记忆管理 | Python + React | 物理隔离记忆库，三层检索，证据溯源 |
| Q5 | PPTSight | Python + React | PPT/PDF 结构化检索与问答系统 |
| Q6 | AI 自动生成示意图 | TypeScript + Bun | 文本到可编辑 SVG/PPTX 矢量图 |
| Q7 | Rust 智能监控模块 | Rust + Tokio | 11类系统采集器，AI-lite分析，15VM集群管理 |

---

## 项目结构

```
xfusion_competition/
├── question1/              # 招投标信息聚合工具
├── question2/              # 文件整理助手
├── question3_delivery/     # OpenClaw 工控板 AI Agent
├── question4_delivery/     # AI 智能体记忆管理
├── question5/              # PPTSight
├── question6/              # AI 自动生成示意图
└── question7_rust_monitor/ # Rust 智能监控模块
```

---

## 技术架构详解

### Q1 - 招投标信息聚合工具

- **架构**：模块化单体 + 5阶段 LLM Agent Pipeline
- **核心功能**：
  - 多源招投标网站抓取（中国政府采购网、公共资源交易平台等）
  - 自然语言意图解析（关键词、区域、时间范围、频率）
  - Word 报告自动生成
  - 增量推送（SQLite 记录已推送公告哈希）
- **技术栈**：Python 3.10+, FastAPI, SQLite, APScheduler
- **创新点**：5 Agent 协同、来源失败隔离、登录态合规抓取

### Q2 - SafeFile Agent 文件整理助手

- **架构**：分层模块化，安全优先设计
- **核心功能**：
  - 零外部依赖（纯 Python 标准库）
  - 对话式文件整理（自然语言提问和指令）
  - 安全预览（dry-run 默认）
  - 风险文件隔离（可执行文件、脚本等进入待复核目录）
  - 历史记录与一键回滚
- **技术栈**：Python 3.10+ (stdlib only), ThreadingHTTPServer
- **创新点**：safe/review 双通道、用户偏好学习

### Q3 - OpenClaw 工控板 AI Agent

- **架构**：多层 Agent + 硬件抽象层
- **核心功能**：
  - 自然语言到真实硬件控制（LLM 生成 TypeScript 代码）
  - JHB100 控制板经 RS485/Modbus RTU 控制外设
  - 硬件串行锁与自动恢复
  - Web 对话界面（支持语音输入）
  - SIM 仿真模式（无硬件时验证逻辑）
- **技术栈**：TypeScript, Node.js, serialport, Vite + Lit
- **创新点**：真实 LLM 生成可编译硬件控制代码、自动修复生成代码

### Q4 - AI 智能体记忆管理

- **架构**：分层架构，物理隔离记忆库
- **核心功能**：
  - 每个 qa_pair_id 独立记忆库，避免交叉污染
  - TF-IDF 三层检索（页面、片段、事实）
  - 双模式求解器（启发式规则 + LLM 推理）
  - 证据溯源（答案可追踪到具体文档和页面）
  - Benchmark 自动评分
- **技术栈**：Python 3.10+, React 18, SQLite
- **创新点**：物理隔离记忆库、题型专用回答器

### Q5 - PPTSight

- **架构**：三层架构 + 混合检索
- **核心功能**：
  - 多格式文档接入（PDF、PPTX、PPT）
  - 结构化解析（PDF 按页抽取，PPTX 解析 slide XML）
  - 三层混合检索（页面级 + chunk + fact）
  - 智能混合 LLM 策略（高置信单选题跳过 LLM）
  - Benchmark 批量处理
- **技术栈**：Python, FastAPI, React/Vite, SQLite
- **测试成绩**：正式测试集 2047 题，successRate 0.999511

### Q6 - AI 自动生成示意图

- **架构**：多 Agent AI Pipeline
- **核心功能**：
  - 文本到可编辑 SVG 矢量图
  - 多 Agent 协作（文档理解 → 结构规划 → JSON 修复 → SVG 渲染）
  - SVG/PNG/PPTX 导出
  - 批量生成支持
  - Kimi K2.6 主链路
- **技术栈**：TypeScript, Bun, D2 diagram language
- **创新点**：文本到可编辑矢量图、D2 图表语言增强

### Q7 - Rust 智能监控模块

- **架构**：分布式 Agent-Controller + AI-lite 分析
- **核心功能**：
  - 11 类系统采集器（CPU、内存、磁盘、inode、进程、FD、僵尸进程、文件事件、网络、I/O 延迟、自定义检查）
  - AI-lite 本地分析（异常分类、趋势分析、根因解释）
  - 15 VM Fleet 管理
  - 安全处置闭环（默认 dry-run、allowlist、危险命令拒绝）
- **技术栈**：Rust 2024, Tokio, Axum, inotify
- **测试覆盖**：162 个测试全部通过（cargo test）

---

## 技术亮点

### 多语言技术栈覆盖
- **Python**：Q1, Q2, Q4, Q5（数据抓取、Agent、Web 服务）
- **TypeScript**：Q3, Q6（Node.js/Bun 运行时，前端交互）
- **Rust**：Q7（系统级监控，高性能采集）
- **React**：Q4, Q5（现代化前端界面）

### AI 深度整合
- 每个赛题都深度整合了大语言模型能力
- 多 Agent 协作模式（Q1 的 5 Agent Pipeline）
- 智能混合策略（Q5 的高置信跳过 LLM）
- AI-lite 本地分析（Q7 的离线异常识别）

### 工程实践
- **安全优先**：Q2 的 dry-run 默认、Q7 的 allowlist 安全执行
- **失败隔离**：Q1 的来源失败不影响整体任务
- **证据溯源**：Q1, Q4, Q5 的答案都可追溯到原始来源
- **测试覆盖**：Q7 的 162 个测试，Q5 的 20 个 pytest 测试

---

## 快速开始

每个项目都有独立的 README 和运行说明，请进入对应目录查看详细文档。

---

## 许可证

参赛作品 - 版权归作者所有。

---

*XFusion AI Hackathon 2026*
