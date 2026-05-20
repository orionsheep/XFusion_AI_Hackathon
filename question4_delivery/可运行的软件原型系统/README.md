# 赛题4 AI 智能体记忆管理原型系统

这是赛题4的可运行 Web 原型系统。系统包含 Hermes LLM Wiki Agent、按题物理独立记忆库、动态建库问答、官方 Benchmark 接入、官方 LLM Judge 评分和审计证据展示。

## 环境要求

- Python 3.10+
- PyYAML：官方评分配置读取需要

如环境缺少 PyYAML：

```bash
python3 -m pip install PyYAML
```

## 启动

```bash
export HERMES_API_KEY="你的比赛模型 API Key"
PYTHONDONTWRITEBYTECODE=1 PORT=7861 python3 run_web.py
```

浏览器打开：

```text
http://127.0.0.1:7861/#/entry
```

## 完整验收

正式演示入口：

```text
http://127.0.0.1:7861/#/demo/full-run
```

点击 `开始完整验收` 后，系统会真实执行：

1. 检查 Hermes Agent 模型连接和官方 Judge 配置。
2. 读取 `data/dataset/reference` 题包。
3. 为每个 `qa_pair_id` 从零构建一个独立 `MemoryStore`。
4. 使用 Hermes LLM Wiki Agent 逐题作答。
5. 自动生成 `outputs/submission.json` 和 `outputs/debug_traces.json`。
6. 调用 `benchmark/scripts/run_scoring.py`，启用官方 LLM Judge。
7. 展示总分、缺失、校验、逐题证据和审计事件。

完整验收不允许降级：没有模型密钥、模型探针失败或模型作答失败时，流程会直接失败，不会改用规则答案冒充模型结果。

每轮完整验收都会新建：

```text
outputs/demo_runs/<run_id>/events.jsonl
outputs/demo_runs/<run_id>/status.json
outputs/demo_runs/<run_id>/scoring_stdout.txt
```

## 用户导入演示

用户体验入口：

```text
http://127.0.0.1:7861/#/user/chat
```

支持粘贴文本或上传 `.txt`、`.md`、`.json`、`.csv` 文件。动态数据只写入 `outputs/dynamic_memory/`，不会修改官方题包、答案或提交文件。

## 后端接口

主要接口：

```text
POST /api/demo/full-run/start
GET  /api/demo/full-run/status?run_id=...
GET  /api/demo/full-run/events?run_id=...

POST /api/memory/dynamic/ingest
POST /api/memory/libraries/{library_id}/ask
GET  /api/memory/libraries/{library_id}/audit

GET  /api/contest/overview
POST /api/contest/generate
POST /api/contest/score
```

正式现场建议使用 `/api/demo/full-run/*` 对应的完整验收页面。

## 命令行复现

模型作答生成：

```bash
python3 generate_submission.py --dataset data/dataset --out outputs/submission.json --debug outputs/debug_traces.json --mode hermes --isolation question
```

官方评分：

```bash
python3 benchmark/scripts/run_scoring.py \
  --answers data/dataset/reference \
  --submission outputs/submission.json \
  --output-dir data/dataset/scoring_results
```

规则评分仅用于本地对照，正式演示以官方 LLM Judge 为准。

## 公平性说明

- 生成阶段只读取 `questions.json` 和对应 `contexts/*.txt`。
- 生成阶段不读取 `reference/*/answers.json`。
- `answers.json` 只在官方 Benchmark 评分阶段由评分脚本读取。
- API Key 只通过环境变量传入，不写入源码、YAML 或提交结果。

## 目录说明

```text
memory_agent/          # 记忆库、检索、Hermes 客户端和 Agent 作答逻辑
web_frontend/          # 双入口 Web 前端：完整验收、用户模式、测评后台
benchmark/             # 官方评分脚本和配置
data/dataset/          # 样例题包；完整集到手后覆盖这里
outputs/               # 运行时自动生成，交付包中保持干净
vendor/hermes-agent/   # Hermes Agent 参考源码
```
