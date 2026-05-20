# XFusion AI Hackathon 2026 - Competition Projects

This repository contains all 7 competition projects for the XFusion AI Hackathon 2026.

## Overview

| Question | Name | Technology Stack | Description |
|----------|------|-----------------|-------------|
| Q1 | Bid Aggregator | Python + FastAPI | Multi-source bid information aggregation tool |
| Q2 | SafeFile Agent | Python (stdlib only) | File organization assistant with safety-first design |
| Q3 | OpenClaw Industrial Control | TypeScript + Node.js | AI Agent for industrial control board |
| Q4 | AI Memory Management | Python + React | Intelligent agent memory management system |
| Q5 | PPTSight | Python + React | PPT/PDF structured retrieval and Q&A |
| Q6 | AI Diagram Generation | TypeScript + Bun | AI-powered diagram generation from text |
| Q7 | Rust System Monitor | Rust + Tokio | Intelligent system monitoring with AI analysis |

## Project Structure

```
xfusion_competition/
├── question1/              # Bid Aggregator
├── question2/              # SafeFile Agent
├── question3_delivery/     # OpenClaw Industrial Control
├── question4_delivery/     # AI Memory Management
├── question5/              # PPTSight
├── question6/              # AI Diagram Generation
└── question7_rust_monitor/ # Rust System Monitor
```

## Technical Architecture

### Q1 - Bid Aggregator
- **Architecture**: 5-stage LLM Agent Pipeline
- **Key Features**: Multi-source web scraping, natural language intent parsing, Word report generation
- **Stack**: Python 3.10+, FastAPI, SQLite, APScheduler

### Q2 - SafeFile Agent
- **Architecture**: Layered modular with safety-first design
- **Key Features**: Zero external dependencies, dry-run by default, reversible operations
- **Stack**: Python 3.10+ (stdlib only), ThreadingHTTPServer

### Q3 - OpenClaw Industrial Control
- **Architecture**: Multi-layered agent with hardware abstraction
- **Key Features**: Natural language to hardware control, AI code generation, Modbus/RS485
- **Stack**: TypeScript, Node.js, serialport, Vite + Lit

### Q4 - AI Memory Management
- **Architecture**: Layered with physical isolation per question
- **Key Features**: TF-IDF memory storage, dual-mode solver, evidence tracing
- **Stack**: Python 3.10+, React 18, SQLite

### Q5 - PPTSight
- **Architecture**: Three-tier with hybrid retrieval
- **Key Features**: PDF/PPTX structured parsing, three-layer retrieval, smart LLM routing
- **Stack**: Python, FastAPI, React/Vite, SQLite

### Q6 - AI Diagram Generation
- **Architecture**: Multi-agent AI pipeline
- **Key Features**: Text-to-diagram, SVG/PNG/PPTX export, batch processing
- **Stack**: TypeScript, Bun, D2 diagram language

### Q7 - Rust System Monitor
- **Architecture**: Distributed Agent-Controller with AI-lite analysis
- **Key Features**: 11 system collectors, local AI analysis, 15VM fleet management
- **Stack**: Rust 2024, Tokio, Axum, inotify

## License

Competition projects - All rights reserved by the authors.

---

*Generated for XFusion AI Hackathon 2026*
