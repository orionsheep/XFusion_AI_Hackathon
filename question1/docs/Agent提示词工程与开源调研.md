# Agent 提示词工程与开源调研

## 1. 本地参考：tianyancha-cli-main

`E:\赛题1\tianyancha-cli-main` 对本项目最有价值的工程模式：

- Agent-first CLI：stdout 使用稳定 JSON 信封，stderr 放日志，便于 Agent 稳定解析。
- 凭证治理：token/API Key 通过环境变量或本地配置读取，不写入代码；认证失败时给出可操作错误码。
- 组合报告：`dossier` 将多个接口结果合并成结构化报告，且单个模块失败不阻断整体结果。
- dry-run/可观测：复杂任务先列出将调用的接口，便于解释成本和风险。
- 技能文档：把工具调用方式、错误处理和多跳 Playbook 写成 Agent 可读说明。

迁移到招投标工具后的对应设计：

- `SourceResult` 与 `RunResult` 继续使用结构化对象。
- Web/API 返回 `download_url / sources / preview / agent`，保持 Agent 可读。
- 登录态 Cookie 和模型 API Key 都只从环境变量或本地配置读取。
- `AgentTrace` 记录 5 个真实 Agent 的提示词步骤、模型状态、失败回退原因。

## 2. 比赛模型 API 接入

从《编程大赛模型 API 接入指南》抽取到的信息：

- 端点：`http://218.28.9.108:50053/v1`
- 协议：OpenAI 兼容 `chat/completions`
- 认证：`Authorization: Bearer <API Key>`
- 推荐：开启流式输出；本工具客户端兼容流式和非流式，Agent JSON 解析会在响应格式不兼容时自动降级重试。
- 可用模型：`kimi-k2.6`、`glm-5.1`、`qwen3.6-plus`、`qwen3.6-max-preview`、`deepseek-v4-pro`、`MiniMax/MiniMax-M2.7`、`xfusion/DeepSeek-V4-Flash`、`xfusion/GLM-5.1`、`xfusion/MiniMax-M2.7`。

当前实现：

- `bid_aggregator/llm.py`：轻量 OpenAI 兼容客户端，不新增 SDK 依赖。
- `bid_aggregator/agent.py`：真实运行 5 段 Agent：意图解析、多源检索、字段抽取、质量复核、Word 成稿；字段抽取阶段批量审阅公告，生成模型摘要、风险复核和行动建议。
- 默认模型为 `kimi-k2.6`；默认无 Key 不调用模型，设置 `HACKATHON_API_KEY` 或在未提交的 `config.json` / `config.local.json` 中写入 `llm.api_key` 后自动启用。
- `python main.py doctor` 会检查模型端点、Key 配置和来源状态，但不会输出 Key 明文。

## 3. 开源方案对比

| 方案 | 可借鉴点 | 是否本轮采用 |
| --- | --- | --- |
| LangGraph | 长流程、状态机、持久化、人审节点；适合把“解析-抓取-审阅-推送”做成图 | 不引入依赖，借鉴其有状态节点设计 |
| AutoGen | 多 Agent 对话协作，适合 Researcher/Extractor/Reviewer 分工 | 不引入依赖，借鉴多角色提示词 |
| CrewAI | Flow 负责状态和顺序，Crew 负责复杂自主任务 | 不引入依赖，借鉴 Flow + Crew 边界 |
| LlamaIndex | Agentic RAG、工具选择、报告生成 | 不引入依赖，借鉴“工具 + 证据”的设计 |
| trafilatura | 成熟的网页正文抽取库，适合从公告详情页去除导航、页脚和模板噪声 | 已作为可选依赖接入，失败时回退 BeautifulSoup |
| Crawl4AI | LLM-friendly crawler，可输出 Markdown/JSON，支持动态页面 | 后续可替换部分动态页面爬虫 |
| Scrapy | 稳定成熟的结构化爬虫框架 | 本轮不用，避免一小时内迁移成本 |

参考链接：

- LangGraph README: https://github.com/langchain-ai/langgraph/blob/main/README.md
- AutoGen paper: https://arxiv.org/abs/2308.08155
- CrewAI docs: https://docs.crewai.com/introduction
- LlamaIndex Agents: https://docs.llamaindex.ai/en/stable/use_cases/agents/
- trafilatura docs: https://trafilatura.readthedocs.io/
- Crawl4AI docs: https://docs.crawl4ai.com/
- Scrapy docs: https://docs.scrapy.org/

## 4. 可引用论文

- Chain-of-Thought Prompting: https://arxiv.org/abs/2201.11903  
  用于说明复杂任务可通过分步提示提升推理能力。本项目不要求模型输出隐式推理，只把流程拆成可观测步骤。

- ReAct: https://arxiv.org/abs/2210.03629  
  用于说明“推理 + 工具调用”交替的 Agent 范式。本项目对应为：解析条件、调用抓取工具、基于证据生成审阅结果。

- Toolformer: https://arxiv.org/abs/2302.04761  
  用于说明模型可以学习何时调用外部 API/工具。本项目把外部工具显式化，降低比赛现场不确定性。

- Retrieval-Augmented Generation: https://arxiv.org/abs/2005.11401  
  用于说明生成内容应基于外部检索证据。本项目所有模型摘要都附带来源链接和原文摘要。

- Reflexion: https://arxiv.org/abs/2303.11366  
  用于说明 Agent 可利用反馈改进后续行为。本项目可扩展为：用户在 Web UI 标记误报后，写入下一次筛选策略。

- Self-RAG: https://arxiv.org/abs/2310.11511  
  用于说明检索、生成和自我批判结合可提升事实性。本项目当前实现了模型风险复核和回退记录。

## 5. 推荐演示话术

本工具不是把所有事情交给大模型，而是“确定性代码兜底 + 模型增强”：

1. 规则解析保证四要素稳定命中。
2. 爬虫负责真实来源和证据链接。
3. 去重、字段抽取、增量推送由代码保证一致性。
4. 模型只对已抓取证据做审阅、摘要和风险解释。
5. 模型失败时不阻断 Word 输出，报告里会说明回退原因。

这套设计既满足客观评分，又能在主观评分里体现 Agent 工程、提示词工程和可解释性。
