# XFusion AI Hackathon - Competition Projects

This repository contains all competition projects for the XFusion AI Hackathon.

## Projects Overview

| Question | Name | Technology Stack | Description |
|----------|------|-----------------|-------------|
| Q1 | Bid Aggregator | Python + FastAPI | 招投标信息聚合工具 |
| Q2 | SafeFile Agent | Python (stdlib only) | 文件整理助手 |
| Q3 | OpenClaw Industrial Control | TypeScript + Node.js | 工控板AI Agent |
| Q4 | AI Memory Management | Python + React | 智能体记忆管理原型系统 |
| Q6 | AI Diagram Generation | TypeScript + Bun | AI自动生成示意图 |
| Q7 | Rust System Monitor | Rust + Tokio | Rust智能监控模块 |

## Project Structure

```
xfusion_competition/
├── question1/              # 招投标信息聚合工具
│   ├── docs/                # Documentation
│   ├── source/              # Source code
│   └── videos/              # Demo videos
├── question2/               # 文件整理助手
│   ├── docs/
│   ├── source/
│   └── videos/
├── question3_openclaw/      # OpenClaw工控板
│   ├── docs/
│   ├── openclaw-agent-system/
│   └── videos/
├── question3_delivery/        # 赛题3交付材料
├── question4_delivery/       # AI智能体记忆管理
│   ├── docs/
│   ├── 可运行的软件原型系统/
│   └── videos/
├── question6/                # AI自动生成示意图
│   ├── docs/
│   ├── hyperframes/
│   └── videos/
└── question7_rust_monitor/   # Rust智能监控
    ├── docs/
    └── videos/
```

## Technical Architecture Analysis

Each project has been deeply analyzed for its technical architecture. See individual project directories for detailed documentation.

### Q1 - Bid Aggregator
- **Architecture**: Modular monolithic with 5-stage LLM Agent Pipeline
- **Key Features**: Multi-source web scraping, natural language intent parsing, Word report generation
- **Stack**: Python 3.10+, FastAPI, SQLite, APScheduler

### Q2 - SafeFile Agent
- **Architecture**: Layered modular with safety-first design
- **Key Features**: Zero external dependencies, dry-run by default, reversible operations
- **Stack**: Python 3.10+ (stdlib only), ThreadingHTTPServer

### Q3 - OpenClaw Industrial Control
- **Architecture**: Multi-layered agent architecture with hardware abstraction
- **Key Features**: Natural language to hardware control, AI code generation, Modbus/RS485
- **Stack**: TypeScript, Node.js, serialport, Vite + Lit

### Q4 - AI Memory Management
- **Architecture**: Layered with physical isolation per question
- **Key Features**: TF-IDF memory storage, dual-mode solver, evidence tracing
- **Stack**: Python 3.10+, React 18, built-in HTTP server

### Q6 - AI Diagram Generation
- **Architecture**: Three-tier with multi-agent AI pipeline
- **Key Features**: Text-to-diagram, SVG/PNG/PPTX export, batch processing
- **Stack**: TypeScript, Bun, D2 diagram language

### Q7 - Rust System Monitor
- **Architecture**: Distributed Agent-Controller with AI-lite analysis
- **Key Features**: 11 system collectors, local AI analysis, 15VM fleet management
- **Stack**: Rust 2024, Tokio, Axum, inotify

## Getting Started

Each project has its own setup instructions in its respective directory. Please refer to individual README files for detailed setup and usage instructions.

## License

Competition projects - All rights reserved by the authors.

---

*Generated for XFusion AI Hackathon 2026*
