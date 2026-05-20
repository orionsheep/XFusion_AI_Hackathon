# 赛题4提交材料 总说明

本目录按赛题要求整理为四类交付材料：

1. `可运行的软件原型系统/`：Web 原型、Agent 后端、Benchmark、样例 dataset、前端验收台和必要源码。
2. `JSON结果文件/`：当前样例集自检产物；拿到完整集后需用完整验收流程重新生成并覆盖。
3. `系统演示录屏/`：样例录屏与录屏说明；正式提交前需录制完整集现场运行过程。
4. `技术说明文档/`：系统架构、记忆机制和工程实现说明。

完整运行步骤见：`最终展示运行步骤.md`。

## 当前交付状态

- 已按干净交付目录整理，不包含历史 `demo_runs`、Judge 缓存、pycache 或 `.git` 目录。
- 当前随包保留样例集，用于在申请第二批完整数据前自检。
- 完整验收页面默认使用 Hermes LLM Wiki Agent 作答，并使用官方 Benchmark + 官方 LLM Judge 评分。
- 完整验收不允许降级：模型密钥缺失、模型探针失败或模型作答失败时，流程会直接失败。

## 现场主流程

```bash
cd 可运行的软件原型系统
export HERMES_API_KEY="你的比赛模型 API Key"
PYTHONDONTWRITEBYTECODE=1 PORT=7861 python3 run_web.py
```

浏览器打开：

```text
http://127.0.0.1:7861/#/entry
```

正式演示主入口：

```text
http://127.0.0.1:7861/#/demo/full-run
```

点击 `开始完整验收` 后，系统会从 0 开始执行：

1. 检查 Hermes Agent 与官方 Judge 配置。
2. 读取官方题包。
3. 从零构建每个 `qa_pair_id` 的独立记忆库。
4. Hermes Agent 逐题作答并展示每题输出和证据。
5. 生成 `outputs/submission.json`。
6. 调用官方 Benchmark + 官方 LLM Judge 评分。
7. 输出审计和交付路径。

生成阶段不读取 `reference/*/answers.json`；答案文件只允许由官方评分脚本在评分阶段读取。

## 第二批完整数据使用方式

拿到完整集后，把完整集 `dataset/` 覆盖到：

```text
可运行的软件原型系统/data/dataset/
```

然后重新运行完整验收。跑完后，将系统自动生成的结果复制到 `JSON结果文件/`：

```bash
cp 可运行的软件原型系统/outputs/submission.json JSON结果文件/submission.json
cp 可运行的软件原型系统/outputs/debug_traces.json JSON结果文件/debug_traces.json
cp 可运行的软件原型系统/data/dataset/scoring_results/outputs/summary.json JSON结果文件/summary.json
```

## 辅助演示

用户导入新数据并问答：

```text
http://127.0.0.1:7861/#/user/chat
```

该页面用于展示动态建库、切块、索引、检索、问答和隔离审计，不替代官方 Benchmark 评测。
