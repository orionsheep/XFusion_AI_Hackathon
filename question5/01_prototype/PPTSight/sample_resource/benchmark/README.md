# Benchmark CLI 使用说明

本目录只包含命令行 benchmark，不包含在线界面。

## 快速测试

```bash
./quick_test.sh
```

## 正式评测命令

```bash
python3 -m ppt_benchmark_evaluator.cli \
  --gold ../json/answer_set.json \
  --submission 参赛系统填完的问题集JSON \
  --output report.json
```

## 输入文件

| 参数 | 说明 |
|---|---|
| `--submission` | 参赛系统填完答案后的问题集 JSON |
| `--gold` | `../json/answer_set.json` |
| `--output` | 评分报告输出路径 |
| `--concurrency` | 并发评测 worker 数，默认 `24`；如现场接口限流，可手动降到 `8`、`4` 或 `2` |

## 输出分数

运行时默认在终端 stderr 显示进度条，便于观察长时间评测进度；如需关闭可添加 `--no-progress`。报告中同时给出 `objectiveScore`、`maxObjectiveScore`、`normalizedScore`、`totalScore`、`elapsedSeconds` 和 `concurrency`。当前答案集没有 `goldEvidence` 时，检索模块不计入有效满分，建议使用 `normalizedScore` 排名。

性能分和稳定性分会受到答案正确率约束；只提交格式完整但答案错误，不会获得高分。

## 大模型配置

开放题大模型评审使用 `llm_judge_config.json`。该文件默认关闭大模型评审，且不包含真实 URL、模型名或密钥。比赛时按组委会统一提供的信息填写。

当前配置模板已预填 `Qwen3-VL-30B-A3B-Instruct` 的网关地址和模型名，但不包含密钥。使用大模型评审时，将 `enabled` 改为 `true` 并填写 `apiKey`。该网关实测默认 `--concurrency 24` 可稳定完成完整集评测；如果现场接口限流，可降到 `8`、`4` 或 `2`。配置文件中的 `maxRetries` 可用于处理临时网络错误。
