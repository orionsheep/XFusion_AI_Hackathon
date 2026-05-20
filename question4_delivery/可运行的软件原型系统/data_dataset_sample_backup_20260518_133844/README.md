# Dataset 使用说明

这个目录是参赛者直接使用的数据题包。你主要需要做三件事：

1. 看题目和上下文
2. 生成 `submission.json`
3. 查看本地评分结果

```text
dataset/
|-- reference/          # 题目、上下文、样例评分答案
|-- submission/         # 你的提交结果与满分样例
`-- scoring_results/    # 本地评分输出
```

## 先抓住两个关键点

1. 评分主要通过 `qa_pair_id` 匹配题目和答案。
生成 `submission.json` 时，必须使用正确的 `qa_pair_id`。

2. 每一类题型的问答，都是基于该题型目录下的上下文材料设计的。
为了获得更高得分，应按“题型 + 对应上下文”做好记忆管理，不要把所有上下文简单混在一起处理。

## 你应该怎么用

建议按这个顺序：

1. 打开 `reference/all_questions.json`
这是全部题目的主入口，也是快速检查题目 ID、核对是否漏答的核心文件。它只用于汇总题目和核对 `qa_pair_id`，不承担上下文索引作用。

2. 按题型阅读材料
进入 `reference/accurate_retrieval/`、`reference/conflict_resolution/`、`reference/long_range_understanding/`、`reference/test_time_learning/`，查看：
- `questions.json`
- `contexts/*.txt`

3. 设计记忆管理方式
结合题型和对应上下文，组织记忆写入、检索、更新、冲突消解和长上下文调用。

4. 生成提交结果
把系统输出写入：

```text
submission/my_submission/submission.json
```

5. 查看满分样例
如果你想确认格式或答案风格，可以参考：

```text
submission/perfect_submission/submission.json
```

这份文件主要用于跑通本地评分链路和对照格式，不要直接在它上面修改后作为你自己的提交结果。

运行评分脚本，并将 `perfect_submission/submission.json` 作为输入提交文件后，系统会在本地生成：

```text
scoring_results/perfect_submission/summary.json
scoring_results/perfect_submission/<task>/score.json
```

说明：部分题型含 LLM 判分，结果可能有轻微波动，因此满分样例偶尔不一定严格显示为满分。

6. 运行本地评分
评分命令在 `benchmark/README.md` 中查看。

7. 查看评分结果
评分完成后，结果在：

```text
scoring_results/my_submission/
```

## reference 里有什么

```text
reference/
|-- all_questions.json
|-- accurate_retrieval/
|-- conflict_resolution/
|-- long_range_understanding/
`-- test_time_learning/
```

每个题型目录结构一致：

```text
<task>/
|-- questions.json
|-- answers.json
`-- contexts/
```

这些文件分别用来做什么：

- `all_questions.json`
  全部题目入口。优先看这个文件，并以其中的 `qa_pair_id` 生成提交结果。这个文件主要用来核对题目和 `qa_pair_id`。

- `questions.json`
  当前题型下的题目列表，适合分题型分析。这里的题目就是从当前题型目录下的上下文材料中出的。

- `contexts/*.txt`
  当前题型下的上下文材料。某道题属于哪个题型，就去哪个题型目录下的 `contexts` 找对应材料，不要跨题型去找，也不要把 `all_questions.json` 当成统一上下文入口。

- `answers.json`
  样例评分答案，用于本地评分和理解答案风格。不要把它当作正式提交结果。

## submission 里怎么放结果

本目录下有两个子目录：

```text
submission/
|-- my_submission/
`-- perfect_submission/
```

你自己的结果放到：

```text
submission/my_submission/submission.json
```

`my_submission/submission.json` 已预置四类题型的答案样式示例，分别对应精准检索、冲突解决、长程理解和测试时学习。

格式如下：

```json
{
  "results": [
    {
      "qa_pair_id": "ar_ref_xxx",
      "answer": "你的答案"
    }
  ]
}
```

注意：

- `qa_pair_id` 必须正确，Benchmark 主要靠它匹配答案和题目。
- 提交顺序不会影响评分。
- 未作答题目会影响结果。
- 列表型答案可以写成 JSON 数组。

## 去哪里看分

本地评分后，重点看：

```text
scoring_results/my_submission/summary.json
scoring_results/my_submission/<task>/score.json
```

- `summary.json`
  看四大项得分总览、详细明细、缺题数和校验问题。

- `<task>/score.json`
  看单题得分和指标细节。

如果你想对照本地跑出的满分结果，可以查看：

```text
scoring_results/perfect_submission/summary.json
```

正常情况下，这份满分汇总结果应具有以下特征：

- 四大项 `task_overview` 均为 `100.0`
- `missing_queries = 0`
- `validation_issue_count = 0`
