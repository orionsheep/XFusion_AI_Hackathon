# Benchmark 使用说明

这个目录是本地评分程序。你主要用它做两件事：

1. 检查 `submission.json` 的格式是否正确
2. 对自己的结果做本地评分

## 运行前先准备环境

本地评分需要 Python 环境。

- Python 版本要求：`>= 3.10`
- 建议先创建独立虚拟环境，再安装依赖
- 为避免 PowerShell 激活脚本、执行策略或路径识别问题，推荐直接使用虚拟环境里的 Python，不强依赖“激活环境”这一步

### Windows PowerShell

下面以 Windows PowerShell 为例。请按顺序执行：

先进入 `benchmark/` 目录：

```powershell
cd benchmark
```

再创建虚拟环境：

```powershell
python -m venv .venv
```

最后安装依赖：

```powershell
.\.venv\Scripts\python.exe -m pip install -e .
```

### macOS / Linux

如果你使用 macOS 或 Linux，请按顺序执行：

先进入 `benchmark/` 目录：

```bash
cd benchmark
```

再创建虚拟环境：

```bash
python3 -m venv .venv
```

最后安装依赖：

```bash
./.venv/bin/python -m pip install -e .
```

### 如果你已有可用 Python 环境

如果你已经有可用的 Python 环境，也至少需要在 `benchmark/` 目录下执行：

```powershell
python -m pip install -e .
```

### 补充说明

- `python -m venv .venv` 第一次创建环境时可能会持续几十秒到几分钟，请等待其完成，不要中途打断。
- 如果 `.\.venv\Scripts\python.exe` 不存在，通常说明虚拟环境尚未创建成功，请重新执行一次 `python -m venv .venv`。
- 如果你明确知道自己当前 Python 环境可用，也可以跳过 `.venv`，直接在当前环境中执行 `python -m pip install -e .`。

## 先知道这件事

评分时，Benchmark 会读取同级 `../dataset/` 下的题包和你的提交结果：

- 题目、上下文和样例评分答案：`../dataset/reference/`
- 你的提交结果：`../dataset/submission/my_submission/submission.json`
- 本地评分输出：`../dataset/scoring_results/my_submission/`

Benchmark 主要通过 `qa_pair_id` 匹配“这条答案对应哪一道题”。
因此，生成提交结果时必须保证 `qa_pair_id` 正确。

## 你应该怎么用

### 标准流程

建议按这个顺序：

1. 如果你是第一次使用这个交付包，建议先用 `../dataset/submission/perfect_submission/submission.json` 跑通一次本地评分，再接入你自己的系统。
2. 先在 `../dataset/README.md` 中确认题包结构、题目 ID 和提交文件位置。
3. 准备 Python 环境并安装依赖。
4. 配置 LLM Judge：编辑 `configs/llm_api.yaml`。
5. 从交付包根目录进入当前目录：

```powershell
cd benchmark
```

6. 如果你当前是在验证环境是否跑通，先运行满分样例命令：

Windows PowerShell:

```powershell
.\.venv\Scripts\python.exe scripts/run_scoring.py --submission ../dataset/submission/perfect_submission/submission.json
```

macOS / Linux:

```bash
./.venv/bin/python scripts/run_scoring.py --submission ../dataset/submission/perfect_submission/submission.json
```

如果你没有使用 `.venv`，也可以直接运行：

```powershell
python scripts/run_scoring.py --submission ../dataset/submission/perfect_submission/submission.json
```

说明：部分题型含 LLM 判分，结果可能有轻微波动，因此满分样例偶尔不一定严格显示为满分。

7. 接入你自己系统输出的答案后，再运行标准评分命令。

Windows PowerShell:

```powershell
.\.venv\Scripts\python.exe scripts/run_scoring.py --submission ../dataset/submission/my_submission/submission.json
```

macOS / Linux:

```bash
./.venv/bin/python scripts/run_scoring.py --submission ../dataset/submission/my_submission/submission.json
```

8. 到以下目录查看评分结果：

```text
../dataset/scoring_results/my_submission/
```

如果你没有使用 `.venv`，也可以直接运行：

```powershell
python scripts/run_scoring.py --submission ../dataset/submission/my_submission/submission.json
```

## 评分前需要配置什么

本地评分默认依赖 LLM Judge。运行前请先在 `configs/llm_api.yaml` 中配置：

- `model`
- `api_key` 或对应环境变量
- `base_url`

评测使用的模型 API 由组委会提供，请联系对应接口人获取相关配置。

## 评分结果怎么看

本地评分后，重点看两个文件：

```text
../dataset/scoring_results/my_submission/summary.json
../dataset/scoring_results/my_submission/<task>/score.json
```

- `summary.json`
  用来看四大项得分总览、各任务详细明细、缺题数和校验问题。

- `<task>/score.json`
  用来看单题得分和指标细节。

### 常见检查项

- `task_overview`
  四大项得分总览。

- `task_scores`
  四类任务的详细得分展开。

- `missing_queries`
  未作答题目数量。

- `validation_issue_count`
  提交格式或题目 ID 问题数量。

## 这个目录里有哪些核心文件

```text
benchmark/
|-- scripts/run_scoring.py
|-- configs/
`-- scorer/
```

- `scripts/run_scoring.py`
  标准评分命令入口。参赛者主要使用这个脚本。

- `configs/`
  评分配置和 LLM Judge 配置。

- `scorer/`
  评分程序源码。如需进一步了解打分逻辑，可查看这里的实现。

## 如果你想看打分逻辑

如果你想快速定位评分逻辑，建议优先看这些文件：

- `scripts/run_scoring.py`
  标准运行入口，先看整体调用方式。

- `scorer/config/metric_registry.py`
  看不同题型/指标组如何路由到具体评分指标。

- `scorer/config/scorer_config.py`
  看评分权重和汇总相关配置。

- `scorer/engine.py`
  看单题和整包评分的主流程。

如果你只需要完成本地评分，直接使用 `scripts/run_scoring.py` 即可；如果你想进一步理解评分细节，再按上面的顺序查看。
