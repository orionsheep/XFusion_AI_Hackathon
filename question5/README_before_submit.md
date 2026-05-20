# 赛题5提交材料说明

本目录按照赛题文档要求整理为 4 个二级文件夹：

1. `可运行的软件原型系统`
   - 包含 PPTSight Web 原型系统源码、必要样例资源、预置 SQLite 索引库、运行说明。
2. `JSON结果文件`
   - 已放入正式测试集最终提交 JSON：`final_submission.json`
   - 已放入本地官方 evaluator 评分报告：`benchmark_report.json`
3. `系统演示录屏`
   - 已放入两个录屏文件：
     - `系统功能技术演示视频.mp4`
     - `完整测试过程录屏.mp4`
4. `技术说明文档`
   - 包含系统技术说明、测试说明、约 3 分钟演示口播稿、赛题原文档备份。

当前正式测试集结果：

- 本提交包使用刚优化后的智能混合 benchmark 架构版本。
- 正式测试集题目数：`2047`
- 正式提交 JSON：`JSON结果文件/final_submission.json`
- 本地官方 evaluator 报告：`JSON结果文件/benchmark_report.json`
- normalizedScore：`49.7591`
- objectiveScore：`27.3675 / 55.0`
- answerMean：`0.472372`
- averageLatencyMs：`13549.958`
- successRate：`0.999511`
- 版本策略：单一智能混合管线，高置信单选题跳过 LLM，短答/判断/多选/疑难题调用 LLM。

录屏文件：

- 系统功能技术演示视频：`系统演示录屏/系统功能技术演示视频.mp4`
- 完整测试过程录屏：`系统演示录屏/完整测试过程录屏.mp4`

安全说明：

- 本提交包不包含 `.env` 文件。
- 本提交包不包含 API Key。
- 本提交包已移除 `answer_set.json`。
- 当前不放入旧 `72.557` JSON，避免误交；`JSON结果文件` 中已是正式测试集结果。
