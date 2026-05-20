# 测试说明

## 当前代码版本

- 版本名称：PPTSight 智能混合 benchmark 版本
- 正式提交 JSON：`../JSON结果文件/final_submission.json`
- 本地官方 evaluator 报告：`../JSON结果文件/benchmark_report.json`
- 正式测试集题目数：`2047`
- normalizedScore：`49.7591`
- objectiveScore：`27.3675 / 55.0`
- answerMean：`0.472372`
- averageLatencyMs：`13549.958`
- successRate：`0.999511`

## 已执行验证

```powershell
python -m pytest tests/test_llm_service.py `
  tests/test_workspace_service.py::test_answer_question_uses_llm_when_enabled_and_passes_retrieved_evidence `
  tests/test_workspace_service.py::test_answer_question_falls_back_to_deterministic_answer_when_llm_fails `
  tests/test_workspace_service.py::test_answer_question_reports_missing_llm_key_without_calling_model `
  tests/test_workspace_service.py::test_answer_question_reports_no_evidence_before_llm_call `
  tests/test_workspace_service.py::test_smart_routing_skips_llm_for_confident_single_choice `
  tests/test_workspace_service.py::test_smart_routing_calls_llm_for_short_answer_to_preserve_accuracy `
  tests/test_workspace_service.py::test_smart_routing_calls_llm_for_true_false_to_preserve_accuracy `
  tests/test_workspace_service.py::test_smart_routing_calls_llm_for_uncertain_choice `
  tests/test_frontend_localization.py `
  tests/test_frontend_security.py `
  tests/test_config.py -q
```

结果：

```text
20 passed in 1.26s
```

前端构建：

```powershell
cd frontend
npm.cmd run build
```

结果：

```text
vite build succeeded
```

## 正式测试集 benchmark 命令

```powershell
python scripts/run_benchmark.py --use-llm --llm-timeout 8 --llm-workers 8 --questions <正式测试集question_set.json路径> --output ../../JSON结果文件/final_submission.json
```

当前正式测试集本地官方 evaluator 评分结果：

```text
itemCount=2047
normalizedScore=49.7591
objectiveScore=27.3675/55.0
answerMean=0.472372
averageLatencyMs=13549.958
successRate=0.999511
```
