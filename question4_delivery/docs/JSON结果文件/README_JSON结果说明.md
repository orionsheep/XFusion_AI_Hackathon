# JSON 结果文件说明

本目录保存评测结果 JSON 产物。

当前随包文件是样例集自检结果；申请第二批完整数据后，必须通过 Web 完整验收流程重新生成并覆盖。

## 正式完整集完成后应包含

```text
submission.json
debug_traces.json
summary.json
```

- `submission.json`：系统自动生成的最终作答结果。
- `debug_traces.json`：逐题策略、证据链、来源和隔离审计。
- `summary.json`：官方 Benchmark + 官方 LLM Judge 评分汇总。

## 生成来源

从 `可运行的软件原型系统/` 启动 Web 验收台后，在 `#/demo/full-run` 点击 `开始完整验收`。完成后复制：

```bash
cp 可运行的软件原型系统/outputs/submission.json JSON结果文件/submission.json
cp 可运行的软件原型系统/outputs/debug_traces.json JSON结果文件/debug_traces.json
cp 可运行的软件原型系统/data/dataset/scoring_results/outputs/summary.json JSON结果文件/summary.json
```

## 公平性说明

- `submission.json` 必须由系统自动生成，禁止人工修改答案。
- 生成阶段不读取 `reference/*/answers.json`。
- `answers.json` 只在官方 Benchmark 评分阶段使用。
- 每个 `qa_pair_id` 使用物理独立记忆库进行作答。
