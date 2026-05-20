# 赛题5 PPT 文档结构化检索与问答

本仓库用于 AI Hackathon 2026 决赛赛题 5：PPT/PPTX/PDF 文档结构化检索与问答。

## 内容

- `赛题5文档.docx`：赛题原始说明。
- `����5 PPT�ĵ��ṹ���������ʴ�_������/`：组委会提供的样例集、JSON、benchmark。
- `docs/plans/2026-05-17-ppt-structured-qa-plan.md`：完整可落地技术方案与实施计划。
- `docs/plans/2026-05-17-open-source-base-comparison.md`：GitHub 开源基座调研、优劣势对比与整合方案。

## 当前建议路线

采用 `kotaemon/RAGFlow` 的 RAG 与引用体验，结合 `MinerU/Docling` 的文档结构化解析，并自研 benchmark JSON batch runner 与五类题型适配器。

核心优先级：

1. 文档页级结构化解析。
2. FTS + vector + numeric fact 混合检索。
3. 单选、多选、判断、简答、开放题的题型专用回答器。
4. 自动填写评测 JSON。
5. Web 原型展示页级证据与页面预览。

