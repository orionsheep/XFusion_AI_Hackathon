from __future__ import annotations

import json
from typing import Any

from .llm import HackathonLLMClient
from .models import AgentStep, AgentTrace, QueryIntent, SourceResult, TenderRecord


INTENT_AGENT_PROMPT = """你是招投标聚合工具的意图解析 Agent。
任务：复核代码已解析出的四要素：关键词、区域、时间范围、频率/发送时间。
硬性要求：
1. 只能依据用户原始问题和代码解析结果复核，不要扩写用户没有表达的条件。
2. 发现明显冲突时给出 correction_suggestion；没有冲突时保持空字符串。
3. 输出合法 JSON，不要输出 Markdown。
JSON:
{"global_insight":"一句话说明四要素是否可执行","confidence":0.0,"correction_suggestion":""}"""

SOURCE_AGENT_PROMPT = """你是招投标聚合工具的多源检索 Agent。
任务：根据查询条件和来源执行结果，判断本次多源覆盖是否稳定，给出降级说明。
硬性要求：
1. 只基于输入的来源状态、命中数、错误和登录态，不要编造来源。
2. 必须关注至少 3 个来源覆盖、登录态来源是否可用、失败来源是否可解释。
3. 输出合法 JSON，不要输出 Markdown。
JSON:
{"global_insight":"一句话来源覆盖判断","source_plan":[{"source":"来源名","decision":"use|fallback|skip","reason":"原因"}]}"""

FIELD_AGENT_PROMPT = """你是招投标聚合工具的字段抽取 Agent。
任务：只基于输入的公告证据，抽取可写入 Word 的核心摘要、截止风险和行动建议。
硬性要求：
1. 不编造输入中没有的项目事实、金额、联系人、附件或截止时间。
2. core_summary、risk_insight、action_suggestion 都控制在 80 个汉字以内。
3. 如果无法确认字段，写“未识别”或给出人工复核提示，不要猜。
4. relevance 只能是 high/medium/low，用于说明与关键词和区域的匹配程度。
5. 输出合法 JSON，不要输出 Markdown。
JSON:
{"global_insight":"一句话字段抽取结论","records":[{"index":1,"core_summary":"摘要","risk_insight":"风险","action_suggestion":"建议","deadline":"YYYY-MM-DD 或未识别","relevance":"high"}]}"""

QUALITY_AGENT_PROMPT = """你是招投标聚合工具的质量复核 Agent。
任务：复核候选公告是否满足关键词、区域、时间范围、字段完整性和事实一致性要求。
硬性要求：
1. 只基于输入的 match_stats、来源状态和公告证据判断质量。
2. 明确指出是否出现宽松兜底、登录态缺失、字段缺失或失败来源。
3. 输出合法 JSON，不要输出 Markdown。
JSON:
{"global_insight":"一句话质量结论","quality_gate":"pass|review|fail","issues":["问题1"]}"""

REPORT_AGENT_PROMPT = """你是招投标聚合工具的 Word 成稿 Agent。
任务：基于最终公告证据和质量复核信息，生成报告级总体洞察。
硬性要求：
1. 不新增公告事实，只做报告组织和阅读提示。
2. 结论要服务于评委核验：四要素、来源、正文、字段、风险、耗时。
3. 输出合法 JSON，不要输出 Markdown。
JSON:
{"global_insight":"一句话报告重点","report_focus":["重点1","重点2"]}"""

AGENT_STAGE_PROMPTS = [
    ("意图解析 Agent", INTENT_AGENT_PROMPT),
    ("多源检索 Agent", SOURCE_AGENT_PROMPT),
    ("字段抽取 Agent", FIELD_AGENT_PROMPT),
    ("质量复核 Agent", QUALITY_AGENT_PROMPT),
    ("Word 成稿 Agent", REPORT_AGENT_PROMPT),
]


def run_agent_enrichment(
    intent: QueryIntent,
    records: list[TenderRecord],
    config: dict,
    *,
    candidate_records: list[TenderRecord] | None = None,
    source_results: list[SourceResult] | None = None,
) -> AgentTrace:
    client = HackathonLLMClient.from_config(config)
    trace = AgentTrace(enabled=client.enabled, model=client.model)
    configured_max_records = int((config.get("llm", {}) or {}).get("max_records", 8))
    max_records = max(5, configured_max_records)
    review_records = records or list(candidate_records or [])
    selected = review_records[:max_records]

    if not client.enabled:
        trace.steps.append(AgentStep("模型接入", "跳过", "未设置 HACKATHON_API_KEY/XFUSION_API_KEY，使用规则摘要。"))
        trace.steps.extend(_rule_fallback_steps(intent, records, candidate_records or [], source_results or []))
        return trace

    prompts = [
        ("意图解析 Agent", INTENT_AGENT_PROMPT, _build_intent_prompt(intent)),
        ("多源检索 Agent", SOURCE_AGENT_PROMPT, _build_source_prompt(intent, source_results or [])),
        ("字段抽取 Agent", FIELD_AGENT_PROMPT, _build_field_prompt(intent, selected, source_results or [])),
        (
            "质量复核 Agent",
            QUALITY_AGENT_PROMPT,
            _build_quality_prompt(intent, selected, source_results or [], config.get("_match_stats", {})),
        ),
        ("Word 成稿 Agent", REPORT_AGENT_PROMPT, _build_report_prompt(intent, selected, source_results or [])),
    ]
    for name, system_prompt, user_prompt in prompts:
        try:
            payload = client.json_chat(
                [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ]
            )
        except Exception as exc:  # pragma: no cover - external model/network varies.
            trace.error = f"{type(exc).__name__}: {exc}"
            trace.steps.append(AgentStep(name, "失败", "模型调用失败，已回退为规则摘要。"))
            trace.steps.extend(_remaining_fallback_steps(name, intent, records, candidate_records or [], source_results or []))
            break

        if name == "字段抽取 Agent":
            _apply_payload(selected, payload)
            detail = f"模型返回 {len(payload.get('records', []))} 条字段抽取结果。"
            if selected and not records:
                detail = f"正式结果为空，模型改审阅 {len(selected)} 条来源候选。"
            elif selected:
                detail = f"选择前 {len(selected)} 条公告做字段抽取和风险复核。"
            else:
                detail = "无候选公告，模型转为空结果字段诊断。"
            trace.steps.append(AgentStep(name, "完成", detail))
            if selected and not records:
                trace.steps.append(AgentStep("候选审阅", "完成", detail))
            if not selected:
                trace.steps.append(AgentStep("空结果诊断", "完成", "模型已根据查询条件和来源状态输出诊断建议。"))
        else:
            insight = str(payload.get("global_insight") or "").strip()
            trace.steps.append(AgentStep(name, "完成", insight or _default_stage_detail(name, intent, selected, source_results or [])))
            if name in {"质量复核 Agent", "Word 成稿 Agent"} and insight:
                trace.summary = insight
    return trace


def _build_intent_prompt(intent: QueryIntent) -> str:
    payload = {
        "raw_query": intent.raw_query,
        "parsed": {
            "keyword": intent.keyword,
            "region": intent.region or "",
            "province": intent.province or "",
            "city": intent.city or "",
            "district": intent.district or "",
            "start_date": intent.start_date.isoformat(),
            "end_date": intent.end_date.isoformat(),
            "frequency": intent.frequency or "",
            "send_time": intent.send_time or "",
            "weekday": intent.weekday or "",
            "month_day": intent.month_day or "",
            "interval_minutes": intent.interval_minutes or "",
            "run_date": intent.run_date.isoformat() if intent.run_date else "",
        },
    }
    return "请复核以下四要素解析是否可执行：\n" + _json(payload)


def _build_source_prompt(intent: QueryIntent, source_results: list[SourceResult]) -> str:
    return (
        "请判断本次来源覆盖和失败降级是否满足比赛演示要求。\n"
        f"解析条件：{_json(_intent_payload(intent))}\n"
        f"来源状态：{_json(_source_payload(source_results))}"
    )


def _build_field_prompt(intent: QueryIntent, records: list[TenderRecord], source_results: list[SourceResult]) -> str:
    if not records:
        return _build_empty_diagnostic_prompt(intent, source_results)
    return _build_review_prompt(intent, records)


def _build_quality_prompt(
    intent: QueryIntent,
    records: list[TenderRecord],
    source_results: list[SourceResult],
    match_stats: dict | None,
) -> str:
    payload = {
        "intent": _intent_payload(intent),
        "match_stats": match_stats or {},
        "sources": _source_payload(source_results),
        "公告证据": _record_payload(records),
    }
    return "请复核本次结果的数据质量、字段完整性和事实一致性：\n" + _json(payload)


def _build_report_prompt(intent: QueryIntent, records: list[TenderRecord], source_results: list[SourceResult]) -> str:
    payload = {
        "intent": _intent_payload(intent),
        "sources": _source_payload(source_results),
        "公告证据": _record_payload(records),
        "空结果诊断": not bool(records),
    }
    return "请生成 Word 报告级总体洞察，报告不得新增事实：\n" + _json(payload)


def _build_review_prompt(intent: QueryIntent, records: list[TenderRecord]) -> str:
    evidence = _record_payload(records)
    return (
        "请审阅以下招投标公告证据，并输出 JSON：\n"
        "{\n"
        '  "global_insight": "一句话总体洞察",\n'
        '  "records": [\n'
        '    {"index": 1, "core_summary": "不超过80字", "risk_insight": "不超过80字", '
        '"action_suggestion": "不超过80字", "deadline": "YYYY-MM-DD 或未识别", "relevance": "high"}\n'
        "  ]\n"
        "}\n\n"
        f"用户问题：{intent.raw_query}\n"
        f"解析条件：关键词={intent.keyword}，区域={intent.region or '未限定'}，"
        f"时间={intent.start_date.isoformat()} 至 {intent.end_date.isoformat()}\n"
        f"公告证据：{_json(evidence)}"
    )


def _record_payload(records: list[TenderRecord]) -> list[dict[str, Any]]:
    evidence = [
        {
            "index": index,
            "title": record.title,
            "publish_date": record.publish_date,
            "source": record.source,
            "url": record.url,
            "deadline": record.deadline or "未识别",
            "rule_risk": record.risk or "需人工确认截止时间",
            "attachments": record.attachment_urls,
            "summary": record.summary[:360],
            "llm_summary": record.llm_summary or "",
            "llm_risk": record.llm_risk or "",
        }
        for index, record in enumerate(records, start=1)
    ]
    return evidence


def _build_empty_diagnostic_prompt(intent: QueryIntent, source_results: list[SourceResult]) -> str:
    return (
        "空结果诊断：本次查询没有进入报告的公告记录，请只基于查询条件和来源状态输出 JSON：\n"
        "{\n"
        '  "global_insight": "说明最可能原因和下一步建议",\n'
        '  "records": []\n'
        "}\n\n"
        f"用户问题：{intent.raw_query}\n"
        f"解析条件：关键词={intent.keyword}，区域={intent.region or '未限定'}，"
        f"时间={intent.start_date.isoformat()} 至 {intent.end_date.isoformat()}\n"
        f"来源状态：{_json(_source_payload(source_results))}"
    )


def _apply_payload(records: list[TenderRecord], payload: dict) -> None:
    by_index = {item.get("index"): item for item in payload.get("records", []) if isinstance(item, dict)}
    for index, record in enumerate(records, start=1):
        item = by_index.get(index)
        if not item:
            continue
        record.llm_summary = _clean_model_text(item.get("core_summary"), limit=100) or None
        record.llm_risk = _clean_model_text(item.get("risk_insight"), limit=100) or None
        record.action_suggestion = _clean_model_text(item.get("action_suggestion"), limit=100) or None
        deadline = _clean_model_text(item.get("deadline"), limit=40)
        if deadline and deadline != "未识别" and not record.deadline:
            record.deadline = deadline


def _source_payload(source_results: list[SourceResult]) -> list[dict[str, Any]]:
    return [
        {
            "source": result.source,
            "records": len(result.records),
            "error": result.error or "",
            "authenticated": result.authenticated,
            "requires_login": result.requires_login,
            "search_strategy": result.search_strategy or "",
            "authority_tier": result.authority_tier or "",
            "coverage": result.coverage or "",
            "matched_region": result.matched_region or "",
        }
        for result in source_results
    ]


def _intent_payload(intent: QueryIntent) -> dict[str, Any]:
    return {
        "raw_query": intent.raw_query,
        "keyword": intent.keyword,
        "region": intent.region or "",
        "province": intent.province or "",
        "city": intent.city or "",
        "district": intent.district or "",
        "start_date": intent.start_date.isoformat(),
        "end_date": intent.end_date.isoformat(),
        "frequency": intent.frequency or "",
        "send_time": intent.send_time or "",
        "task_id": intent.task_id,
    }


def _rule_fallback_steps(
    intent: QueryIntent,
    records: list[TenderRecord],
    candidate_records: list[TenderRecord],
    source_results: list[SourceResult],
) -> list[AgentStep]:
    selected_count = len(records or candidate_records)
    successful_sources = len([source for source in source_results if source.records and not source.error])
    return [
        AgentStep("意图解析 Agent", "规则兜底", f"关键词={intent.keyword}；区域={intent.region or '未限定'}；时间={intent.start_date} 至 {intent.end_date}。"),
        AgentStep("多源检索 Agent", "规则兜底", f"已按代码来源适配器调度；成功来源 {successful_sources} 个。"),
        AgentStep("字段抽取 Agent", "规则兜底", f"使用页面解析和规则字段抽取，候选 {selected_count} 条。"),
        AgentStep("质量复核 Agent", "规则兜底", "使用关键词、区域、时间范围、标题相似度和截止时间规则复核。"),
        AgentStep("Word 成稿 Agent", "规则兜底", "使用确定性 Word 模板生成报告。"),
    ]


def _remaining_fallback_steps(
    failed_name: str,
    intent: QueryIntent,
    records: list[TenderRecord],
    candidate_records: list[TenderRecord],
    source_results: list[SourceResult],
) -> list[AgentStep]:
    remaining: list[AgentStep] = []
    fallback_steps = _rule_fallback_steps(intent, records, candidate_records, source_results)
    seen_failed = False
    for step in fallback_steps:
        if step.name == failed_name:
            seen_failed = True
            continue
        if seen_failed:
            remaining.append(step)
    return remaining


def _default_stage_detail(
    name: str,
    intent: QueryIntent,
    records: list[TenderRecord],
    source_results: list[SourceResult],
) -> str:
    if name == "意图解析 Agent":
        return f"四要素已复核：{intent.keyword} / {intent.region or '未限定'}。"
    if name == "多源检索 Agent":
        return f"复核 {len(source_results)} 个来源状态。"
    if name == "质量复核 Agent":
        return f"复核 {len(records)} 条候选公告。"
    return "模型已返回结构化结果。"


def _clean_model_text(value: Any, *, limit: int) -> str:
    text = str(value or "").strip()
    if len(text) > limit:
        return text[:limit].rstrip()
    return text


def _json(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))
