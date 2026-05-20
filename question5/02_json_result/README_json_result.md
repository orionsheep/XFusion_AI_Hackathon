# JSON 结果文件说明

本目录包含正式测试集重新生成的 benchmark 输出文件。

- `final_submission.json`：正式测试集提交 JSON。
- `benchmark_report.json`：本地官方 evaluator 评分报告。

当前正式测试集评分结果：

- 题目总数：`2047`
- normalizedScore：`49.7591`
- objectiveScore：`27.3675 / 55.0`
- answerMean：`0.472372`
- averageLatencyMs：`13549.958`
- successRate：`0.999511`

重新生成命令示例：

```powershell
cd ..\可运行的软件原型系统\PPTSight
python scripts/run_benchmark.py --use-llm --llm-timeout 8 --llm-workers 8 --questions <正式测试集question_set.json路径> --output ../../JSON结果文件/final_submission.json
```

说明：

- `answer_set.json` 未放入提交包。
- 提交 JSON 保留了标准模板结构，并填充 `modelAnswer`、`evidence`、`confidence`、`status`、`latencyMs` 等字段。
- 如果评委提供标准答案用于本地验证，只把它传给官方 evaluator 评分，不用于系统生成逻辑。
