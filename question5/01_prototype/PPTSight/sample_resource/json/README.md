# JSON 文件说明

本目录包含问题集、答案集和提交格式样例。正式提交不是单独的 answers 文件，参赛系统应直接在组委会提供的问题集 JSON 的 `tasks` 中填写答案字段，然后提交填完的问题集 JSON。

## 文件说明

| 文件 | 说明 |
|---|---|
| `question_set.json` | 参赛系统读取并填写答案的问题集 |
| `answer_set.json` | benchmark 评分使用的答案集 |
| `submission_sample_before.json` | 问题集填写前的样子，只包含题目和待填写字段 |
| `submission_sample_after.json` | 问题集填写后的样子，正式提交时应保持这种结构 |

## benchmark 输入

benchmark 评分只需要两份 JSON：

```text
填完的问题集 JSON + 对应答案集 JSON -> 评分报告
```

命令格式：

```bash
python3 -m ppt_benchmark_evaluator.cli \
  --gold 答案集JSON \
  --submission 填完的问题集JSON \
  --output report.json
```

## 各题型填写格式

| `questionType` | `modelAnswer` 格式 | 示例 |
|---|---|---|
| `single_choice` | 字符串，一个选项字母 | `"A"` |
| `multiple_choice` | 字符串数组，多个选项字母；建议按字母升序 | `["A", "C"]` |
| `true_false` | 填写 `✅` 或 `❌` | `✅` |
| `short_answer` | 字符串，简短答案 | `"表格填充"` |
| `open_ended` | 字符串，完整回答 | `"该方案的核心优势包括..."` |

## 其他字段

| 字段 | 类型 | 说明 |
|---|---|---|
| `evidence` | array | 证据数组，没有证据填 `[]` |
| `confidence` | number / null | 置信度，建议 0 到 1 |
| `status` | string | 成功填 `success`，失败填 `failed` |
| `latencyMs` | number / null | 单题响应时间，单位毫秒 |

`evidence` 推荐格式：

```json
[
  {
    "docId": "资料文件名.pdf",
    "page": 3,
    "quote": "支持答案的原文片段"
  }
]
```
