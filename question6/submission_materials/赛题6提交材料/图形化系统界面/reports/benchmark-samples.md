# Benchmark Samples Report

Generated at: 2026-05-18T16:23:56.409Z
Endpoint: http://localhost:4184/api/generate-diagram
Dataset: E:\赛题6\赛题6 AI自动生成示意图_样例集\赛题6 AI自动生成示意图_样例集\dataset

Summary: 4/4 passed, 0 failed.

| sample | status | source | elapsedMs | svgOk | nodeCount | edgeCount | coveragePercent | missingTerms | error |
| --- | --- | ---: | ---: | --- | ---: | ---: | ---: | --- | --- |
5G核心网与MEC融合架构 | pass | ai | 27677 | true | 18 | 17 | 100% | - | -
OODA.Boyd | pass | ai | 18166 | true | 10 | 9 | 100% | - | -
Robust Graph Neural Architecture Search | pass | ai | 97839 | true | 18 | 16 | 100% | - | -
Waterfall_vs_iterative | pass | fallback | 39092 | true | 16 | 15 | 88% | 需求分析, 阶段封闭 | -

## Failure Criteria

- HTTP status is not 200
- SVG is empty
- SVG is not parsable
- nodeCount < 5
- edgeCount < 4
- Response contains invalid temperature
- Response contains an unhandled exception
