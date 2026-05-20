# Dataset 使用说明

这个目录是正式测试时直接使用的数据题包。你主要需要做三件事：

1. 看题目和上下文
2. 分别生成三次独立运行的 `submission.json`
3. 查看三次本地评分结果

```text
dataset/
|-- reference/          # 正式测试题包：题目、上下文、评分答案
|-- submission/         # 三次独立运行结果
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

4. 分别生成三次独立运行结果
把三次运行得到的系统输出分别写入：

```text
submission/run_01/submission.json
submission/run_02/submission.json
submission/run_03/submission.json
```

5. 运行本地评分
评分命令在 `benchmark/README.md` 中查看。

6. 查看评分结果
评分完成后，结果在：

```text
scoring_results/run_01/
scoring_results/run_02/
scoring_results/run_03/
scoring_results/final_summary.json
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
  评分答案文件，用于本地评分。不要把它当作提交结果。

## submission 里怎么放结果

本目录下有三个子目录：

```text
submission/
|-- run_01/
|-- run_02/
`-- run_03/
```

三次独立运行结果分别放到：

```text
submission/run_01/submission.json
submission/run_02/submission.json
submission/run_03/submission.json
```

这三个 `submission.json` 模板中，已经预置了四类题型的答案样式示例，分别对应精准检索、冲突解决、长程理解和测试时学习。

格式如下：

```json
{
  "results": [
    {
      "qa_pair_id": "ar_bm_xxx",
      "answer": "你的答案"
    }
  ]
}
```

注意：

- `qa_pair_id` 必须正确，Benchmark 主要靠它匹配答案和题目。
- 三个目录中的结果必须来自三次独立完整运行。
- 不得复制同一份结果充当多次运行结果。
- 提交顺序不会影响评分。
- 未作答题目会影响结果。
- 列表型答案可以写成 JSON 数组。

## 去哪里看分

本地评分后，重点看：

```text
scoring_results/run_01/summary.json
scoring_results/run_02/summary.json
scoring_results/run_03/summary.json
scoring_results/final_summary.json
```

以及各自目录下的：

```text
scoring_results/run_01/<task>/score.json
scoring_results/run_02/<task>/score.json
scoring_results/run_03/<task>/score.json
```

- `summary.json`
  看四大项得分总览、详细明细、缺题数和校验问题。

- `final_summary.json`
  看最终重点结果。文件开头的 `final_scores` 会直接给出四大类题目三次均值，以及 `stability_consistency_score`。这个分数会综合三次运行的分数稳定性、答案一致性和作答覆盖率。
  最终提交时，必须与 `submission/run_01~run_03/` 一并打包提交。

- `<task>/score.json`
  看单题得分和指标细节。
