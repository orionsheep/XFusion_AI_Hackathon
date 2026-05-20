# 完整集正式测试结果

本目录保存 2026-05-18 现场完整集测试输出，数据来源为 `data/dataset/reference` 完整集，共 400 题。

## 文件说明

- `submission/run_01/submission.json`：第 1 次完整作答，400/400。
- `submission/run_02/submission.json`：第 2 次完整作答，400/400。
- `submission/run_03/submission.json`：第 3 次完整作答，400/400。
- `scoring_results/final_summary.json`：官方 `benchmark/scripts/run_scoring.py --all-runs` 汇总结果，启用官方 LLM Judge。
- `scoring_results/run_*/summary.json`：每次运行的官方评分摘要。
- `debug_traces/run_*_debug_traces.json`：每题 Agent 作答、证据、隔离审计 trace。
- `debug_traces/*events.jsonl`：高并发生成过程事件日志。

## 完整性

- run_01：400/400，missing=0，duplicate=0，validation=0。
- run_02：400/400，missing=0，duplicate=0，validation=0。
- run_03：400/400，missing=0，duplicate=0，validation=0。

## 官方评分摘要

- accurate_retrieval：48.9307
- conflict_resolution：58.6656
- long_range_understanding：42.8544
- test_time_learning：88.2401
- stability_consistency_score：96.3836
- 加权能力均分（按官方四任务权重 0.3/0.25/0.25/0.2 计算）：57.7072

生成阶段不读取 `reference/*/answers.json`；评分阶段由官方 Benchmark 脚本读取答案文件并启用官方 LLM Judge。
