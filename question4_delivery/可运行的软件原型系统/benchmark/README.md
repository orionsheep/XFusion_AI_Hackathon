# Benchmark 使用说明

这个目录是本地评分程序。你主要用它做两件事：

1. 检查三次 `submission.json` 的格式是否正确
2. 对三次运行结果分别做本地评分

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

- 题目、上下文和评分答案：`../dataset/reference/`
- 第一次提交结果：`../dataset/submission/run_01/submission.json`
- 第二次提交结果：`../dataset/submission/run_02/submission.json`
- 第三次提交结果：`../dataset/submission/run_03/submission.json`
- 本地评分输出：`../dataset/scoring_results/run_01/`、`run_02/`、`run_03/`
- 三次独立运行后的最终汇总：`../dataset/scoring_results/final_summary.json`

Benchmark 主要通过 `qa_pair_id` 匹配“这条答案对应哪一道题”。
因此，生成提交结果时必须保证 `qa_pair_id` 正确。

## 你应该怎么用

### 标准流程

建议按这个顺序：

1. 先在 `../dataset/README.md` 中确认题包结构、题目 ID、三次提交目录和结果位置。
2. 准备 Python 环境并安装依赖。
3. 配置 LLM Judge：编辑 `configs/llm_api.yaml`。
4. 从交付包根目录进入当前目录：

```powershell
cd benchmark
```

5. 推荐先用一条命令并发完成三次评分并生成最终汇总。

Windows PowerShell:

```powershell
.\.venv\Scripts\python.exe scripts/run_scoring.py --all-runs
```

macOS / Linux:

```bash
./.venv/bin/python scripts/run_scoring.py --all-runs
```

如果你没有使用 `.venv`，也可以直接运行：

```powershell
python scripts/run_scoring.py --all-runs
```

6. 如果你只想单独调试某一次运行，也可以分别运行标准评分命令。

Windows PowerShell:

```powershell
.\.venv\Scripts\python.exe scripts/run_scoring.py --submission ../dataset/submission/run_01/submission.json
```

```powershell
.\.venv\Scripts\python.exe scripts/run_scoring.py --submission ../dataset/submission/run_02/submission.json
```

```powershell
.\.venv\Scripts\python.exe scripts/run_scoring.py --submission ../dataset/submission/run_03/submission.json
```

macOS / Linux:

```bash
./.venv/bin/python scripts/run_scoring.py --submission ../dataset/submission/run_01/submission.json
```

```bash
./.venv/bin/python scripts/run_scoring.py --submission ../dataset/submission/run_02/submission.json
```

```bash
./.venv/bin/python scripts/run_scoring.py --submission ../dataset/submission/run_03/submission.json
```

7. 到以下目录查看评分结果：

```text
../dataset/scoring_results/run_01/
../dataset/scoring_results/run_02/
../dataset/scoring_results/run_03/
../dataset/scoring_results/final_summary.json
```

## 评分前需要配置什么

本地评分默认依赖 LLM Judge。运行前请先在 `configs/llm_api.yaml` 中配置：

- `model`
- `api_key` 或对应环境变量
- `base_url`

评测使用的模型 API 由组委会提供，请联系对应接口人获取相关配置。

## 评分结果怎么看

本地评分后，重点看每次运行的：

```text
../dataset/scoring_results/run_01/summary.json
../dataset/scoring_results/run_02/summary.json
../dataset/scoring_results/run_03/summary.json
../dataset/scoring_results/final_summary.json
```

以及各自目录下的：

```text
../dataset/scoring_results/run_01/<task>/score.json
../dataset/scoring_results/run_02/<task>/score.json
../dataset/scoring_results/run_03/<task>/score.json
```

- `summary.json`
  用来看四大项得分总览、各任务详细明细、缺题数和校验问题。

- `final_summary.json`
  用来看最终重点结果。文件开头的 `final_scores` 会把四大类题目三次均值和 `stability_consistency_score` 放在同一层，方便直接查看最终打分项。
  最终提交时，必须将这个文件作为汇总得分文件一并打包提交。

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

- `stability_consistency_score`
  三次独立运行后的稳定性与一致性得分。它会综合 `stability_score`、`consistency_score` 和作答覆盖率，具体拆解可在 `final_summary.json` 中查看。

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
