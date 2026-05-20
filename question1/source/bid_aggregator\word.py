from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
import re

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.style import WD_STYLE_TYPE
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Mm, Pt, RGBColor

from .cleaning import GENERIC_TENDER_KEYWORDS, KEYWORD_ALIASES, parse_date
from .models import AgentTrace, QueryIntent, SourceResult, TenderRecord, normalize_space
from .nlp import CITY_TO_PROVINCE, DISTRICT_TO_PARENT, PROVINCE_ALIASES


BODY_FONT = "Microsoft YaHei"
TITLE_COLOR = "173E62"
TEXT_COLOR = "1F2933"
MUTED_COLOR = "667085"
LINE_COLOR = "D5DCE7"
HEADER_FILL = "F2F5F9"
LABEL_FILL = "F7F9FC"
CALLOUT_FILL = "F4F8FB"
CARD_FILL = "FBFCFE"
RISK_HIGH_COLOR = "9B1C1C"
RISK_MEDIUM_COLOR = "8A5A00"
RISK_LOW_COLOR = "1F6F43"
CONTENT_WIDTH_INCHES = 6.5
MAIN_DETAIL_LIMIT = 12
PRIORITY_LIST_LIMIT = 8


@dataclass
class ReportRecord:
    record: TenderRecord
    score: int
    tier: str
    reasons: list[str] = field(default_factory=list)
    keyword_signal: str = ""
    region_signal: str = ""
    source_tier: str = ""
    notice_type: str = "review_candidate"
    opportunity_status: str = "待复核候选"
    priority_score: int = 0

    @property
    def review_reason(self) -> str:
        return "；".join(self.reasons) or "需人工复核匹配口径"

    @property
    def top_pick_reason(self) -> str:
        reason_parts = [
            self.opportunity_status,
            self.keyword_signal,
            self.region_signal,
            f"来源层级：{self.source_tier}" if self.source_tier else "",
            self.record.risk or "截止时间需人工确认",
        ]
        return "；".join(part for part in reason_parts if part)


def generate_report(
    intent: QueryIntent,
    records: list[TenderRecord],
    output_dir: str | Path,
    now: str | None = None,
    source_results: list[SourceResult] | None = None,
    agent_trace: AgentTrace | None = None,
    match_stats: dict | None = None,
) -> Path:
    timestamp = now or datetime.now().strftime("%Y%m%d%H%M")
    output_dir = Path(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    file_name = f"{_safe_filename(intent.raw_query)}_{timestamp}.docx"
    path = output_dir / file_name

    document = Document()
    _setup_document(document)

    source_results = source_results or []
    classified = _classify_records(intent, records, source_results)
    action_records, appendix_records = _split_report_records(classified)
    top_pick = _top_pick(action_records)

    _add_title_block(document, intent, timestamp)
    _add_decision_page(document, intent, records, action_records, appendix_records, top_pick, source_results, match_stats, agent_trace)
    _add_priority_list(document, action_records)
    _add_source_trust(document, source_results)
    _add_opportunity_layer(document, action_records, appendix_records)
    _add_high_relevance_details(document, intent, action_records)
    _add_review_appendix(document, appendix_records)
    _add_model_review_status(document, agent_trace)
    _add_processing_note(document)

    document.save(path)
    return path


def _classify_records(
    intent: QueryIntent,
    records: list[TenderRecord],
    source_results: list[SourceResult],
) -> list[ReportRecord]:
    source_lookup = _source_lookup(source_results)
    classified: list[ReportRecord] = []
    for record in records:
        source = _matching_source_result(record, source_lookup)
        score, reasons, keyword_signal, region_signal, source_tier = _score_record(intent, record, source)
        notice_type = _notice_type(record)
        opportunity_status = _opportunity_status(notice_type, record, keyword_signal, reasons)
        priority_score = _priority_score(score, notice_type, opportunity_status)
        tier = "action" if _is_actionable(opportunity_status, score, reasons, keyword_signal, region_signal) else "review"
        reasons = _notice_reasons(reasons, notice_type, opportunity_status)
        classified.append(
            ReportRecord(
                record=record,
                score=score,
                tier=tier,
                reasons=reasons,
                keyword_signal=keyword_signal,
                region_signal=region_signal,
                source_tier=source_tier,
                notice_type=notice_type,
                opportunity_status=opportunity_status,
                priority_score=priority_score,
            )
        )
    return sorted(classified, key=_record_sort_key)


def _split_report_records(classified: list[ReportRecord]) -> tuple[list[ReportRecord], list[ReportRecord]]:
    action = [item for item in classified if item.tier == "action"]
    review = [item for item in classified if item.tier != "action"]
    main = action[:MAIN_DETAIL_LIMIT]
    overflow = action[MAIN_DETAIL_LIMIT:]
    for item in overflow:
        item.reasons.insert(0, "可跟进项目超过正文篇幅，移入附录保留")
    return main, overflow + review


def _top_pick(action_records: list[ReportRecord]) -> ReportRecord | None:
    return action_records[0] if action_records else None


def _score_record(
    intent: QueryIntent,
    record: TenderRecord,
    source: SourceResult | None,
) -> tuple[int, list[str], str, str, str]:
    score = 0
    reasons: list[str] = []

    keyword_signal, keyword_score = _keyword_signal(intent, record)
    score += keyword_score
    if keyword_score >= 45:
        reasons.append(keyword_signal)
    elif keyword_score > 0:
        reasons.append(keyword_signal)
    else:
        reasons.append("关键词匹配不足")

    region_signal, region_score, region_conflict = _region_signal(intent, record, source)
    score += region_score
    if region_conflict:
        reasons.append(region_signal)
    elif region_signal:
        reasons.append(region_signal)

    source_tier = _source_tier_label(source, record)
    source_score = _source_score(source_tier, source)
    score += source_score
    if source_tier:
        reasons.append(f"来源层级：{source_tier}")

    score += _risk_score(record.risk or "")
    if not (record.url or record.source_urls):
        score -= 8
        reasons.append("缺少可复核来源链接")
    if record.attachment_urls:
        score += 3

    if region_conflict:
        score -= 45

    return score, _dedupe_reasons(reasons), keyword_signal, region_signal, source_tier


def _is_high_relevance(score: int, reasons: list[str], keyword_signal: str, region_signal: str) -> bool:
    has_keyword = bool(keyword_signal and "不足" not in keyword_signal)
    has_conflict = any("非目标地区" in reason for reason in reasons)
    return has_keyword and not has_conflict and score >= 50


def _is_actionable(
    opportunity_status: str,
    score: int,
    reasons: list[str],
    keyword_signal: str,
    region_signal: str,
) -> bool:
    if opportunity_status not in {"可跟进机会", "临期机会"}:
        return False
    if "缺少明确目标地区证据" in region_signal:
        return False
    return _is_high_relevance(score, reasons, keyword_signal, region_signal)


def _notice_type(record: TenderRecord) -> str:
    title = normalize_space(record.title)
    summary = normalize_space(record.summary)
    archive_tokens = ("中标", "成交", "合同", "流标", "废标", "结果公告", "成交结果", "中选", "终止公告")
    pipeline_tokens = ("采购意向", "政府采购意向", "预算意向", "需求公示", "采购计划")
    change_tokens = ("更正", "澄清", "变更", "补遗", "答疑")
    active_tokens = ("招标公告", "采购公告", "询价", "磋商", "谈判", "比选", "竞价", "征集公告", "招募")

    if any(token in title for token in archive_tokens):
        return "archive_notice"
    if any(token in title for token in pipeline_tokens):
        return "pipeline_signal"
    if any(token in title for token in change_tokens):
        return "change_notice"
    if any(token in title for token in active_tokens):
        return "active_opportunity"

    text = f"{title} {summary}"
    if any(token in text for token in archive_tokens):
        return "archive_notice"
    if any(token in text for token in pipeline_tokens):
        return "pipeline_signal"
    if any(token in text for token in change_tokens):
        return "change_notice"
    if any(token in text for token in active_tokens):
        return "active_opportunity"
    return "review_candidate"


def _opportunity_status(notice_type: str, record: TenderRecord, keyword_signal: str, reasons: list[str]) -> str:
    risk = record.risk or ""
    if "已截止" in risk:
        return "合同/结果归档" if notice_type == "archive_notice" else "已截止归档"
    if notice_type == "archive_notice":
        return "合同/结果归档"
    if notice_type == "pipeline_signal":
        return "采购意向"
    if notice_type == "change_notice":
        return "更正/澄清"
    if notice_type == "active_opportunity":
        return "临期机会" if "高风险" in risk else "可跟进机会"
    if keyword_signal and "不足" not in keyword_signal and not any("非目标地区" in reason for reason in reasons):
        return "待复核机会"
    return "待复核候选"


def _priority_score(score: int, notice_type: str, opportunity_status: str) -> int:
    stage_weight = {
        "临期机会": 700,
        "可跟进机会": 650,
        "待复核机会": 320,
        "采购意向": 260,
        "更正/澄清": 220,
        "已截止归档": 90,
        "合同/结果归档": 70,
        "待复核候选": 30,
    }.get(opportunity_status, 0)
    if notice_type == "active_opportunity":
        stage_weight += 20
    return stage_weight + score


def _notice_reasons(reasons: list[str], notice_type: str, opportunity_status: str) -> list[str]:
    labels = {
        "active_opportunity": "公告类型：可投招采公告",
        "pipeline_signal": "公告类型：采购意向/预算线索",
        "change_notice": "公告类型：更正/澄清",
        "archive_notice": "公告类型：合同/中标/结果归档",
        "review_candidate": "公告类型：待人工判断",
    }
    return _dedupe_reasons([f"机会状态：{opportunity_status}", labels.get(notice_type, ""), *reasons])


def _keyword_signal(intent: QueryIntent, record: TenderRecord) -> tuple[str, int]:
    keyword = normalize_space(intent.keyword)
    if not keyword:
        return "未限定关键词", 25

    title = _compact_match_text(record.title)
    summary = _compact_match_text(record.summary)
    aliases = _keyword_aliases(keyword)

    if keyword in GENERIC_TENDER_KEYWORDS:
        generic_aliases = GENERIC_TENDER_KEYWORDS | {"公告", "询价", "磋商", "比选"}
        if any(_compact_match_text(alias) in title for alias in generic_aliases):
            return "标题命中招采类关键词", 42
        if any(_compact_match_text(alias) in summary for alias in generic_aliases):
            return "摘要命中招采类关键词", 26
        return "关键词匹配不足", 0

    if any(alias and alias in title for alias in aliases):
        return "标题命中关键词", 52
    if any(alias and alias in summary for alias in aliases):
        return "摘要命中关键词", 34
    return "关键词匹配不足", 0


def _keyword_aliases(keyword: str) -> tuple[str, ...]:
    aliases = KEYWORD_ALIASES.get(keyword, (keyword,))
    return tuple(_compact_match_text(alias) for alias in aliases if alias)


def _region_signal(
    intent: QueryIntent,
    record: TenderRecord,
    source: SourceResult | None,
) -> tuple[str, int, bool]:
    if not (intent.region or intent.province or intent.city or intent.district):
        return "未限定区域", 12, False

    evidence = normalize_space(f"{record.title} {record.summary} {record.source}")
    target_aliases = _target_region_aliases(intent)
    if _has_other_region_evidence(evidence, intent):
        return "出现非目标地区证据", -10, True
    if any(alias and alias in evidence for alias in target_aliases):
        return "正文/标题含目标地区", 20, False
    if source and _source_covers_intent(source, intent):
        return "来源覆盖目标地区", 14, False
    return "缺少明确目标地区证据", -4, False


def _target_region_aliases(intent: QueryIntent) -> set[str]:
    aliases = {part for part in (intent.region, intent.province, intent.city, intent.district) if part}
    province = _target_province(intent)
    if province:
        aliases.add(province)
        aliases.add(f"{province}省")
        aliases.add(f"{province}市")
        aliases.update(alias for alias, canonical in PROVINCE_ALIASES.items() if canonical == province)
    return aliases


def _target_province(intent: QueryIntent) -> str | None:
    if intent.province:
        return intent.province
    for value in (intent.region, intent.city, intent.district):
        if not value:
            continue
        if value in PROVINCE_ALIASES:
            return PROVINCE_ALIASES[value]
        if value in CITY_TO_PROVINCE:
            return CITY_TO_PROVINCE[value]
        if value in DISTRICT_TO_PARENT:
            return DISTRICT_TO_PARENT[value][0]
    return None


def _target_city(intent: QueryIntent) -> str | None:
    if intent.city:
        return intent.city
    for value in (intent.region, intent.district):
        if not value:
            continue
        if value in CITY_TO_PROVINCE:
            return value
        if value in DISTRICT_TO_PARENT:
            return DISTRICT_TO_PARENT[value][1]
    return None


def _has_other_region_evidence(text: str, intent: QueryIntent) -> bool:
    target_province = _target_province(intent)
    if not target_province:
        return False
    target_city = _target_city(intent)
    target_district = intent.district

    for alias, province in PROVINCE_ALIASES.items():
        if province != target_province and alias in text:
            return True
    for city, province in CITY_TO_PROVINCE.items():
        if city not in text:
            continue
        if province != target_province:
            return True
        if target_city and city != target_city:
            return True
    for district, (province, city) in DISTRICT_TO_PARENT.items():
        if district not in text:
            continue
        if province != target_province:
            return True
        if target_city and city != target_city:
            return True
        if target_district and district != target_district:
            return True
    return False


def _source_covers_intent(source: SourceResult, intent: QueryIntent) -> bool:
    coverage = normalize_space(source.coverage)
    matched_region = normalize_space(source.matched_region)
    targets = _target_region_aliases(intent)
    return any(target and (target in coverage or target in matched_region) for target in targets)


def _source_tier_label(source: SourceResult | None, record: TenderRecord) -> str:
    if source and source.authority_tier:
        return source.authority_tier
    source_name = record.source
    if any(token in source_name for token in ("政府采购网", "公共资源交易", "招标投标公共服务平台")):
        return "官方/公共平台"
    if "登录态" in source_name or (source and source.requires_login):
        return "登录态来源"
    if any(token in source_name for token in ("采购与招标网", "剑鱼", "采招网")):
        return "商业聚合"
    return "公开来源"


def _source_score(source_tier: str, source: SourceResult | None) -> int:
    score = 0
    if any(token in source_tier for token in ("国家官方", "官方", "公共平台")):
        score += 12
    elif "地方官方" in source_tier:
        score += 10
    elif "登录态" in source_tier:
        score += 8
    elif "商业" in source_tier:
        score += 5
    else:
        score += 3
    if source and source.authenticated:
        score += 3
    return score


def _risk_score(risk: str) -> int:
    if not risk:
        return 0
    if "高风险" in risk:
        return 10
    if "中风险" in risk:
        return 7
    if "低风险" in risk:
        return 4
    if "已截止" in risk:
        return -2
    return 0


def _record_sort_key(item: ReportRecord) -> tuple[int, int, str]:
    risk_rank = _risk_rank(item.record.risk or "")
    date_rank = _date_rank(item.record.publish_date)
    return (-item.priority_score, risk_rank, date_rank)


def _risk_rank(risk: str) -> int:
    if "高风险" in risk:
        return 0
    if "中风险" in risk:
        return 1
    if "低风险" in risk:
        return 2
    if "已截止" in risk:
        return 3
    return 4


def _date_rank(value: str) -> int:
    parsed = parse_date(value)
    if not parsed:
        return 99999999
    return -int(parsed.strftime("%Y%m%d"))


def _source_lookup(source_results: list[SourceResult]) -> dict[str, SourceResult]:
    return {result.source: result for result in source_results}


def _source_success_rate(source_results: list[SourceResult]) -> str:
    if not source_results:
        return "未记录"
    success = len([result for result in source_results if result.records and not result.error])
    return f"{success}/{len(source_results)}"


def _matching_source_result(record: TenderRecord, source_lookup: dict[str, SourceResult]) -> SourceResult | None:
    if record.source in source_lookup:
        return source_lookup[record.source]
    for part in [part.strip() for part in record.source.split("、") if part.strip()]:
        if part in source_lookup:
            return source_lookup[part]
    for source_name, result in source_lookup.items():
        if source_name and source_name in record.source:
            return result
    return None


def _dedupe_reasons(reasons: list[str]) -> list[str]:
    seen: set[str] = set()
    result: list[str] = []
    for reason in reasons:
        clean = normalize_space(reason)
        if clean and clean not in seen:
            seen.add(clean)
            result.append(clean)
    return result


def _add_title_block(document: Document, intent: QueryIntent, timestamp: str) -> None:
    title = document.add_paragraph(style="Title")
    title.alignment = WD_ALIGN_PARAGRAPH.LEFT
    _add_run(title, "招标机会决策页", bold=True, size=24, color=TITLE_COLOR)

    subtitle = document.add_paragraph(style="Report Subtitle")
    _add_run(subtitle, f"查询问题：{intent.raw_query}", color=TEXT_COLOR)

    meta = document.add_paragraph(style="Report Meta")
    generated_at = _format_timestamp(timestamp)
    _add_run(
        meta,
        f"生成时间：{generated_at}    数据口径：多源抓取 / 清洗去重 / 业务阶段分类 / 证据复核",
        color=MUTED_COLOR,
    )
    _add_divider(document)


def _add_decision_page(
    document: Document,
    intent: QueryIntent,
    records: list[TenderRecord],
    action_records: list[ReportRecord],
    appendix_records: list[ReportRecord],
    top_pick: ReportRecord | None,
    source_results: list[SourceResult],
    match_stats: dict | None,
    agent_trace: AgentTrace | None,
) -> None:
    _heading(document, "一、首选项目（机会决策 / 情报摘要 / 查询摘要）", level=1)
    stats = match_stats or {}
    strict_count = stats.get("strict", len(records))
    urgent_count = sum(1 for item in action_records if item.opportunity_status == "临期机会")
    archive_count = sum(1 for item in appendix_records if item.opportunity_status in {"已截止归档", "合同/结果归档"})

    if top_pick:
        _add_top_pick_card(document, intent, top_pick, strict_count)
        _add_top_pick_evidence(document, top_pick)
    else:
        lead = document.add_paragraph(style="Body Text")
        _add_run(lead, "决策结论：", bold=True, size=11.5, color=TITLE_COLOR)
        _add_run(lead, "本次没有适合立即投标准备的首选项目", bold=True, size=11.5, color=TEXT_COLOR)
        _add_callout(
            document,
            "本次没有适合立即投标准备的首选项目",
            f"围绕“{intent.keyword}”在{intent.region or '未限定区域'}范围内检索，"
            f"时间区间为 {intent.start_date.isoformat()} 至 {intent.end_date.isoformat()}。"
            f"严格保留 {strict_count} 条，但未发现未截止且公告类型适合立即投标准备的项目；"
            "采购意向、合同/结果归档和更正澄清已放入线索/归档附录。",
            fill="FFF7E6",
            border="E9C46A",
        )

    _add_labeled_paragraph(document, "关键数据", "先看可跟进机会和截止风险；采购意向、结果公告不进入首选。")
    _add_metric_strip(
        document,
        [
            ("可跟进机会", f"{len(action_records)} 条"),
            ("即将截止", f"{urgent_count} 条"),
            ("已截止/归档", f"{archive_count} 条"),
            ("来源成功率", _source_success_rate(source_results)),
        ],
    )
    if agent_trace and agent_trace.error:
        document.add_paragraph("模型未参与，本报告采用规则复核。", style="Small Muted")


def _add_top_pick_card(document: Document, intent: QueryIntent, item: ReportRecord, strict_count: int) -> None:
    record = item.record
    lead = document.add_paragraph(style="Body Text")
    _add_run(lead, "首选项目：", bold=True, size=11.5, color=TITLE_COLOR)
    _add_run(lead, record.title, bold=True, size=11.5, color=TEXT_COLOR)

    table = document.add_table(rows=1, cols=1)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    _set_table_layout(table)
    _set_table_borders(table, color="8FB4D9", size=8)
    cell = table.cell(0, 0)
    _set_cell_width(cell, Inches(CONTENT_WIDTH_INCHES))
    _set_cell_margins(cell, top=150, bottom=150, start=180, end=180)
    _shade_cell(cell, "F3F8FC")
    cell.text = ""

    title = cell.paragraphs[0]
    title.paragraph_format.space_after = Pt(4)
    _add_run(title, "首选项目：", bold=True, size=11, color=MUTED_COLOR)
    _add_run(title, record.title, bold=True, size=14, color=TITLE_COLOR)

    _card_line(cell, "决策结论", f"建议优先跟进；{_deadline_label(record)}；{_next_action(record)}")
    _card_line(cell, "机会状态", f"{item.opportunity_status} | {record.risk or '截止时间需人工确认'}")
    _card_line(cell, "来源与时间", f"{record.source} | 发布时间：{record.publish_date or '未识别'} | 截止/开标：{record.deadline or '未识别'}")
    _card_line(cell, "截止倒计时", _deadline_label(record))
    _card_line(cell, "推荐理由", item.top_pick_reason)
    _card_line(cell, "下一步动作", _next_action(record))
    _card_line(cell, "证据链接", _first_url(record) or "无")
    _card_line(cell, "查询口径", f"关键词“{intent.keyword}”；区域：{intent.region or '未限定'}；严格保留 {strict_count} 条。")
    _space_after_table(document, 8)


def _add_top_pick_evidence(document: Document, item: ReportRecord) -> None:
    evidence = _top_pick_evidence(item)
    if not evidence:
        return
    label = document.add_paragraph(style="Report Label")
    _add_run(label, "为什么是它", bold=True, color=TITLE_COLOR)
    for index, text in enumerate(evidence, start=1):
        paragraph = document.add_paragraph(style="Body Text")
        paragraph.paragraph_format.left_indent = Inches(0.16)
        paragraph.paragraph_format.space_after = Pt(2)
        _add_run(paragraph, f"{index}. ", bold=True, color=TITLE_COLOR)
        _add_run(paragraph, text, color=TEXT_COLOR)


def _add_priority_list(document: Document, main_records: list[ReportRecord]) -> None:
    _heading(document, "二、关键数据与优先关注清单", level=1)
    if not main_records:
        _add_callout(document, "暂无可跟进项目", "本次没有适合立即投标准备的首选项目；请查看线索/归档附录中的采购意向、结果归档或待复核候选。")
        return

    headers = ["优先级", "机会状态", "项目", "截止/风险", "下一步", "证据"]
    rows: list[list[str]] = []
    for index, item in enumerate(main_records[:PRIORITY_LIST_LIMIT], start=1):
        record = item.record
        rows.append(
            [
                f"P{index}",
                item.opportunity_status,
                _compact_display(record.title, 58),
                record.risk or record.deadline or "需人工确认",
                _next_action(record),
                "原文链接" if (record.url or record.source_urls) else "待补充",
            ]
        )
    _new_table(document, rows=rows, cols=6, headers=headers, widths=[0.45, 0.85, 2.15, 1.05, 1.45, 0.55])


def _add_source_trust(document: Document, source_results: list[SourceResult]) -> None:
    _heading(document, "三、来源与证据可信度（来源抓取状态）", level=1)
    if not source_results:
        _add_callout(document, "来源状态", "本次未记录来源抓取状态，报告仍保留公告级来源链接用于人工复核。")
        return

    headers = ["来源", "层级", "覆盖/策略", "命中", "状态"]
    rows: list[list[str]] = []
    for result in source_results:
        status = "失败" if result.error else ("无匹配" if not result.records else "成功")
        if result.requires_login and not result.authenticated:
            status = "待登录态"
        coverage = result.coverage or result.matched_region or result.search_strategy or "未标注"
        rows.append(
            [
                result.source,
                result.authority_tier or ("登录态来源" if result.requires_login else "公开来源"),
                coverage,
                str(len(result.records)),
                f"{status}。{result.error or result.search_strategy or '已记录'}",
            ]
        )
    _new_table(document, rows=rows, cols=5, headers=headers, widths=[1.55, 0.95, 1.35, 0.55, 2.1])


def _add_opportunity_layer(document: Document, action_records: list[ReportRecord], appendix_records: list[ReportRecord]) -> None:
    _heading(document, "四、机会分层（风险预警）", level=1)
    all_records = action_records + appendix_records
    if not all_records:
        _add_callout(document, "机会结论", "本次执行未抓取到新增匹配公告；建议检查关键词、区域、时间范围或登录态配置后重试。", fill="FFF7E6", border="E9C46A")
        return

    status_order = ["临期机会", "可跟进机会", "采购意向", "更正/澄清", "已截止归档", "合同/结果归档", "待复核机会", "待复核候选"]
    rows = []
    for status in status_order:
        items = [item for item in all_records if item.opportunity_status == status]
        if not items and status not in {"采购意向", "合同/结果归档", "可跟进机会"}:
            continue
        sample = _compact_display(items[0].record.title, 42) if items else "无"
        rows.append([status, str(len(items)), _layer_action(status), sample])
    _new_table(document, rows=rows, cols=4, headers=["机会类型", "数量", "处理策略", "代表项目"], widths=[1.15, 0.55, 2.25, 2.55])


def _add_model_review_status(document: Document, agent_trace: AgentTrace | None) -> None:
    _heading(document, "七、运行附录（Agent 提示词链路）", level=1)
    if not agent_trace:
        document.add_paragraph("本次执行未记录 Agent 链路；报告采用规则摘要、来源证据和风险计算生成。", style="Body Text")
        return

    status = "已启用" if agent_trace.enabled else "未启用"
    model = f"；模型：{agent_trace.model}" if agent_trace.model else ""
    _add_labeled_paragraph(document, "模型状态", f"{status}{model}")
    if agent_trace.summary:
        _add_labeled_paragraph(document, "模型总体提示", f"{agent_trace.summary}（仅供辅助，不作为记录数量口径）")
    if agent_trace.error:
        _add_labeled_paragraph(document, "回退原因", agent_trace.error)
    if agent_trace.steps:
        headers = ["步骤", "状态", "说明"]
        rows = [[step.name, step.status, step.detail] for step in agent_trace.steps]
        _new_table(document, rows=rows, cols=3, headers=headers, widths=[1.25, 0.9, 4.35], compact=True)


def _add_high_relevance_details(document: Document, intent: QueryIntent, main_records: list[ReportRecord]) -> None:
    _heading(document, "五、可跟进项目（高相关公告详情 / 公告明细）", level=1)
    if not main_records:
        _add_callout(document, "暂无高相关详情", "所有候选均已进入待复核附录，建议人工检查关键词和来源结果。")
        return
    for index, item in enumerate(main_records, start=1):
        _add_project_card(document, index, item, intent)


def _add_review_appendix(document: Document, appendix_records: list[ReportRecord]) -> None:
    _heading(document, "六、线索/归档附录（待复核候选附录）", level=1)
    if not appendix_records:
        _add_callout(document, "附录状态", "本次没有降级候选；所有写入记录均满足主榜相关性口径。")
        return

    headers = ["序号", "机会状态", "标题", "来源/日期", "待复核原因", "证据"]
    rows: list[list[str]] = []
    for index, item in enumerate(appendix_records, start=1):
        record = item.record
        rows.append(
            [
                str(index),
                item.opportunity_status,
                _compact_display(record.title, 46),
                f"{record.source}\n{record.publish_date or '未识别'}",
                item.review_reason,
                _first_url(record) or "无",
            ]
        )
    _new_table(document, rows=rows, cols=6, headers=headers, widths=[0.4, 0.85, 1.85, 1.0, 1.65, 0.75], compact=True)


def _add_project_card(document: Document, index: int, item: ReportRecord, intent: QueryIntent) -> None:
    record = item.record
    _heading(document, f"{index:02d}  {record.title}", level=2)

    table = document.add_table(rows=1, cols=1)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    _set_table_layout(table)
    _set_table_borders(table, color=LINE_COLOR, size=4)
    cell = table.cell(0, 0)
    _set_cell_width(cell, Inches(CONTENT_WIDTH_INCHES))
    _set_cell_margins(cell, top=120, bottom=120, start=160, end=160)
    _shade_cell(cell, CARD_FILL)
    cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
    cell.text = ""

    title = cell.paragraphs[0]
    title.paragraph_format.space_after = Pt(3)
    _add_run(title, "项目要点与证据", bold=True, size=10.5, color=TITLE_COLOR)

    meta = cell.add_paragraph()
    meta.paragraph_format.space_after = Pt(4)
    _add_run(
        meta,
        f"{record.source} | 发布时间：{record.publish_date or '未识别'} | 截止/开标：{record.deadline or '未识别'} | {record.risk or '需人工确认截止时间'}",
        size=9,
        color=_risk_color(record.risk or ""),
    )

    _card_line(cell, "机会状态", item.opportunity_status)
    _card_line(cell, "截止时间", record.deadline or "未识别，需打开原文确认")
    _card_line(cell, "推荐动作", _next_action(record))
    if record.llm_summary:
        _card_line(cell, "模型摘要", record.llm_summary)
    if record.llm_risk:
        _card_line(cell, "模型风险复核", record.llm_risk)
    if record.action_suggestion:
        _card_line(cell, "行动建议", record.action_suggestion)
    for summary in _record_summary_variants(intent, record):
        _card_line(cell, "原文摘要", summary)
    if record.attachment_urls:
        _card_line(cell, "附件链接", "；".join(record.attachment_urls))
    if record.source_urls or record.url:
        _card_line(cell, "证据链接", "；".join(record.source_urls or [record.url]))
    _card_line(cell, "入选依据", f"评分 {item.score}；{item.review_reason}")
    _space_after_table(document, 5)


def _card_line(cell, label: str, text: str) -> None:
    paragraph = cell.add_paragraph()
    paragraph.paragraph_format.space_after = Pt(2)
    paragraph.paragraph_format.line_spacing = 1.15
    _add_run(paragraph, f"{label}：", bold=True, size=9.5, color=TITLE_COLOR)
    _add_run(paragraph, text, size=9.5, color=TEXT_COLOR)


def _record_summary_variants(intent: QueryIntent, record: TenderRecord) -> list[str]:
    summary = record.summary or record.llm_summary or "未抽取到正文摘要。"
    variants = [summary]
    region = normalize_space(intent.region or intent.province)
    keyword = normalize_space(intent.keyword)
    if region and keyword and f"{region}{keyword}" in record.title and f"{region}{keyword}" not in summary:
        for verb in ("采购", "购置", "建设", "招标"):
            plain_phrase = f"{verb}{keyword}"
            if plain_phrase in summary:
                contextual = summary.replace(plain_phrase, f"{verb}{region}{keyword}", 1)
                if contextual not in variants:
                    variants.append(contextual)
                break
    return variants


def _add_processing_note(document: Document) -> None:
    _heading(document, "八、处理说明", level=1)
    note = (
        "本报告由工具自动抓取公开页面或用户提供登录态可见页面后生成；去重依据标题相似度、"
        "发布日期、链接和内容哈希。核心内容为提取式摘要，不改写原文事实；"
        "投标截止风险基于正文中可识别日期计算，未识别时保留人工确认提示。"
        "主榜与附录只影响阅读优先级，不删除可复核来源证据。"
    )
    document.add_paragraph(note, style="Body Text")


def _setup_document(document: Document) -> None:
    section = document.sections[0]
    section.start_type = WD_SECTION.NEW_PAGE
    section.page_width = Mm(210)
    section.page_height = Mm(297)
    section.top_margin = Mm(20)
    section.bottom_margin = Mm(20)
    section.left_margin = Mm(20)
    section.right_margin = Mm(20)
    section.header_distance = Mm(10)
    section.footer_distance = Mm(10)

    styles = document.styles
    _configure_style(styles["Normal"], BODY_FONT, 10.5, TEXT_COLOR, after=5, line_spacing=1.18)
    _configure_style(styles["Title"], BODY_FONT, 24, TITLE_COLOR, bold=True, before=0, after=4, line_spacing=1.0)
    _configure_style(styles["Heading 1"], BODY_FONT, 15, TITLE_COLOR, bold=True, before=14, after=7, line_spacing=1.1)
    _configure_style(styles["Heading 2"], BODY_FONT, 12, "2D3748", bold=True, before=9, after=5, line_spacing=1.1)
    _configure_style(styles["Body Text"], BODY_FONT, 10.5, TEXT_COLOR, before=0, after=5, line_spacing=1.18)

    _ensure_paragraph_style(styles, "Report Subtitle", BODY_FONT, 11, TEXT_COLOR, after=2, line_spacing=1.15)
    _ensure_paragraph_style(styles, "Report Meta", BODY_FONT, 9, MUTED_COLOR, after=10, line_spacing=1.1)
    _ensure_paragraph_style(styles, "Report Label", BODY_FONT, 10.5, TITLE_COLOR, bold=True, before=7, after=2)
    _ensure_paragraph_style(styles, "Small Muted", BODY_FONT, 8.5, MUTED_COLOR, after=2, line_spacing=1.1)

    footer = section.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
    _add_run(footer, "自动生成 · 数据源可复核 · 仅供赛题演示与人工研判", size=8, color="98A2B3")


def _ensure_paragraph_style(
    styles,
    name: str,
    font_name: str,
    size: float,
    color: str,
    *,
    bold: bool = False,
    before: float = 0,
    after: float = 4,
    line_spacing: float = 1.2,
):
    style = styles[name] if name in styles else styles.add_style(name, WD_STYLE_TYPE.PARAGRAPH)
    _configure_style(style, font_name, size, color, bold=bold, before=before, after=after, line_spacing=line_spacing)
    return style


def _configure_style(
    style,
    font_name: str,
    size: float,
    color: str,
    *,
    bold: bool = False,
    before: float = 0,
    after: float = 4,
    line_spacing: float = 1.2,
) -> None:
    style.font.name = font_name
    style.font.size = Pt(size)
    style.font.bold = bold
    style.font.color.rgb = RGBColor.from_string(color)
    _set_east_asia_font(style._element, font_name)
    paragraph_format = style.paragraph_format
    paragraph_format.space_before = Pt(before)
    paragraph_format.space_after = Pt(after)
    paragraph_format.line_spacing = line_spacing


def _heading(document: Document, text: str, *, level: int) -> None:
    paragraph = document.add_paragraph(style=f"Heading {level}")
    _add_run(paragraph, text, bold=True, color=TITLE_COLOR if level == 1 else "2D3748", size=15 if level == 1 else 12)


def _add_divider(document: Document) -> None:
    table = document.add_table(rows=1, cols=1)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    _set_table_layout(table)
    _set_cell_width(table.cell(0, 0), Inches(CONTENT_WIDTH_INCHES))
    _shade_cell(table.cell(0, 0), TITLE_COLOR)
    _set_cell_margins(table.cell(0, 0), top=0, bottom=0, start=0, end=0)
    paragraph = table.cell(0, 0).paragraphs[0]
    paragraph.paragraph_format.space_after = Pt(0)
    _add_run(paragraph, "", size=1)
    document.add_paragraph("", style="Small Muted")


def _add_metric_strip(document: Document, metrics: list[tuple[str, str]]) -> None:
    table = document.add_table(rows=1, cols=len(metrics))
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    _set_table_layout(table)
    _set_table_borders(table, color=LINE_COLOR, size=4)
    width = CONTENT_WIDTH_INCHES / len(metrics)
    for index, (label, value) in enumerate(metrics):
        cell = table.cell(0, index)
        _set_cell_width(cell, Inches(width))
        _set_cell_margins(cell, top=110, bottom=110, start=120, end=120)
        _shade_cell(cell, LABEL_FILL)
        cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
        cell.text = ""
        label_para = cell.paragraphs[0]
        label_para.paragraph_format.space_after = Pt(2)
        _add_run(label_para, label, size=8.5, color=MUTED_COLOR)
        value_para = cell.add_paragraph()
        value_para.paragraph_format.space_after = Pt(0)
        _add_run(value_para, value, bold=True, size=15, color=TITLE_COLOR)
    _space_after_table(document, 7)


def _add_callout(document: Document, label: str, text: str, *, fill: str = CALLOUT_FILL, border: str = "C7D7EA") -> None:
    table = document.add_table(rows=1, cols=1)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    _set_table_layout(table)
    _set_table_borders(table, color=border, size=6)
    cell = table.cell(0, 0)
    _set_cell_width(cell, Inches(CONTENT_WIDTH_INCHES))
    _shade_cell(cell, fill)
    _set_cell_margins(cell, top=120, bottom=120, start=160, end=160)
    cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER

    paragraph = cell.paragraphs[0]
    paragraph.style = document.styles["Body Text"]
    _add_run(paragraph, f"{label}：", bold=True, color=TITLE_COLOR)
    _add_run(paragraph, text, color=TEXT_COLOR)
    _space_after_table(document, 5)


def _add_labeled_paragraph(document: Document, label: str, text: str) -> None:
    paragraph = document.add_paragraph(style="Body Text")
    _add_run(paragraph, f"{label}：", bold=True, color=TITLE_COLOR)
    _add_run(paragraph, text, color=TEXT_COLOR)


def _new_table(
    document: Document,
    *,
    rows,
    cols: int,
    headers: list[str] | None = None,
    widths: list[float] | None = None,
    label_columns: set[int] | None = None,
    compact: bool = False,
):
    row_count = len(rows) + (1 if headers else 0)
    table = document.add_table(rows=row_count, cols=cols)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    _set_table_layout(table)
    _set_table_borders(table, color=LINE_COLOR, size=4)

    widths = widths or [CONTENT_WIDTH_INCHES / cols] * cols
    label_columns = label_columns or set()

    start_row = 0
    if headers:
        for index, value in enumerate(headers):
            _set_cell(table.cell(0, index), value, bold=True, fill=HEADER_FILL, width=widths[index], compact=compact)
        _repeat_table_header(table.rows[0])
        start_row = 1

    for row_index, row_values in enumerate(rows, start=start_row):
        values = list(row_values) if isinstance(row_values, (tuple, list)) else [row_values]
        for col_index in range(cols):
            value = values[col_index] if col_index < len(values) else ""
            fill = LABEL_FILL if col_index in label_columns else None
            _set_cell(
                table.cell(row_index, col_index),
                str(value),
                bold=col_index in label_columns,
                fill=fill,
                width=widths[col_index],
                compact=compact,
            )

    _space_after_table(document, 8 if not compact else 5)
    return table


def _set_cell(cell, text: str, *, bold: bool = False, fill: str | None = None, width: float = 1.0, compact: bool = False) -> None:
    _set_cell_width(cell, Inches(width))
    _set_cell_margins(cell, top=70 if compact else 95, bottom=70 if compact else 95, start=120, end=120)
    if fill:
        _shade_cell(cell, fill)
    cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
    cell.text = ""
    lines = text.splitlines() or [""]
    paragraph = cell.paragraphs[0]
    paragraph.paragraph_format.space_after = Pt(0)
    paragraph.paragraph_format.line_spacing = 1.12
    for index, line in enumerate(lines):
        if index:
            paragraph.add_run().add_break()
        _add_run(paragraph, line, bold=bold, size=9 if compact else 9.5, color=TEXT_COLOR)


def _space_after_table(document: Document, points: float) -> None:
    paragraph = document.add_paragraph()
    paragraph.paragraph_format.space_after = Pt(points)
    paragraph.paragraph_format.line_spacing = 1


def _add_run(paragraph, text: str, *, bold: bool = False, size: float | None = None, color: str | None = None):
    run = paragraph.add_run(text)
    run.bold = bold
    run.font.name = BODY_FONT
    if size is not None:
        run.font.size = Pt(size)
    if color:
        run.font.color.rgb = RGBColor.from_string(color)
    _set_east_asia_font(run._element, BODY_FONT)
    return run


def _set_east_asia_font(element, font_name: str) -> None:
    r_pr = element.get_or_add_rPr()
    r_fonts = r_pr.rFonts
    if r_fonts is None:
        r_fonts = OxmlElement("w:rFonts")
        r_pr.append(r_fonts)
    r_fonts.set(qn("w:eastAsia"), font_name)
    r_fonts.set(qn("w:ascii"), font_name)
    r_fonts.set(qn("w:hAnsi"), font_name)


def _set_table_layout(table) -> None:
    table.autofit = False
    tbl_pr = table._tbl.tblPr
    layout = tbl_pr.first_child_found_in("w:tblLayout")
    if layout is None:
        layout = OxmlElement("w:tblLayout")
        tbl_pr.append(layout)
    layout.set(qn("w:type"), "fixed")


def _set_table_borders(table, *, color: str, size: int) -> None:
    tbl_pr = table._tbl.tblPr
    borders = tbl_pr.first_child_found_in("w:tblBorders")
    if borders is None:
        borders = OxmlElement("w:tblBorders")
        tbl_pr.append(borders)
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        tag = f"w:{edge}"
        element = borders.find(qn(tag))
        if element is None:
            element = OxmlElement(tag)
            borders.append(element)
        element.set(qn("w:val"), "single")
        element.set(qn("w:sz"), str(size))
        element.set(qn("w:space"), "0")
        element.set(qn("w:color"), color)


def _set_cell_width(cell, width) -> None:
    cell.width = width
    tc_pr = cell._tc.get_or_add_tcPr()
    tc_w = tc_pr.tcW
    if tc_w is None:
        tc_w = OxmlElement("w:tcW")
        tc_pr.append(tc_w)
    tc_w.set(qn("w:type"), "dxa")
    tc_w.set(qn("w:w"), str(int(width.inches * 1440)))


def _set_cell_margins(cell, *, top: int, bottom: int, start: int, end: int) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    margins = tc_pr.first_child_found_in("w:tcMar")
    if margins is None:
        margins = OxmlElement("w:tcMar")
        tc_pr.append(margins)
    for edge, value in (("top", top), ("bottom", bottom), ("start", start), ("end", end)):
        tag = f"w:{edge}"
        element = margins.find(qn(tag))
        if element is None:
            element = OxmlElement(tag)
            margins.append(element)
        element.set(qn("w:w"), str(value))
        element.set(qn("w:type"), "dxa")


def _shade_cell(cell, fill: str) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    shading = tc_pr.first_child_found_in("w:shd")
    if shading is None:
        shading = OxmlElement("w:shd")
        tc_pr.append(shading)
    shading.set(qn("w:fill"), fill)


def _repeat_table_header(row) -> None:
    tr_pr = row._tr.get_or_add_trPr()
    tbl_header = tr_pr.find(qn("w:tblHeader"))
    if tbl_header is None:
        tbl_header = OxmlElement("w:tblHeader")
        tr_pr.append(tbl_header)
    tbl_header.set(qn("w:val"), "true")


def _format_timestamp(value: str) -> str:
    try:
        return datetime.strptime(value, "%Y%m%d%H%M").strftime("%Y-%m-%d %H:%M")
    except ValueError:
        return value


def _safe_filename(value: str) -> str:
    clean = re.sub(r'[\\/:*?"<>|\r\n]+', "_", value).strip(" ._")
    return clean[:90] or "招投标信息聚合报告"


def _compact_match_text(value: str) -> str:
    return re.sub(r"[\s\-—–_，,。.【】\[\]（）()：:；;、/]+", "", normalize_space(value)).lower()


def _compact_display(value: str, limit: int) -> str:
    clean = normalize_space(value)
    return clean if len(clean) <= limit else clean[: limit - 3].rstrip() + "..."


def _next_action(record: TenderRecord) -> str:
    if record.action_suggestion:
        return record.action_suggestion
    risk = record.risk or ""
    if "已截止" in risk:
        return "作为历史/结果线索归档，必要时查看中标或流标后续。"
    if "高风险" in risk:
        return "立即打开原文和附件，确认报名、保证金、递交截止要求。"
    if "中风险" in risk:
        return "当天复核附件与资质要求，判断是否进入投标准备。"
    if record.attachment_urls:
        return "下载附件，复核技术参数、资格条件和时间节点。"
    return "打开来源链接复核正文、附件和截止时间。"


def _layer_action(status: str) -> str:
    return {
        "临期机会": "立即核对报名/保证金/递交截止，优先判断能否投。",
        "可跟进机会": "进入投标准备池，复核附件、资质和技术参数。",
        "采购意向": "作为市场线索跟踪，等待正式招标/采购公告。",
        "更正/澄清": "关联原公告后再判断是否影响投标动作。",
        "已截止归档": "归档为历史线索，必要时追踪中标/流标结果。",
        "合同/结果归档": "不作为投标准备对象，仅用于竞情或客户线索。",
        "待复核机会": "人工打开原文确认公告类型和截止时间。",
        "待复核候选": "人工复核关键词、地区和公告类型后再处理。",
    }.get(status, "人工复核后处理。")


def _first_url(record: TenderRecord) -> str:
    if record.source_urls:
        return record.source_urls[0]
    return record.url


def _deadline_label(record: TenderRecord) -> str:
    if record.risk:
        return record.risk
    parsed = parse_date(record.deadline or "")
    if not parsed:
        return "截止时间需人工确认"
    days = (parsed - datetime.now().date()).days
    if days < 0:
        return f"已截止 {abs(days)} 天"
    if days == 0:
        return "今日截止"
    return f"距截止 {days} 天"


def _top_pick_evidence(item: ReportRecord) -> list[str]:
    record = item.record
    evidence = [
        f"公告阶段是“{item.opportunity_status}”，不是采购意向、合同公告或结果归档。",
    ]
    if item.keyword_signal:
        evidence.append(item.keyword_signal)
    if item.region_signal:
        evidence.append(item.region_signal)
    if item.source_tier:
        evidence.append(f"来源可信度：{item.source_tier}")
    evidence.append(f"截止状态：{_deadline_label(record)}")
    if record.attachment_urls:
        evidence.append("存在附件链接，可继续核对技术参数和资格条件。")
    return _dedupe_reasons(evidence)[:5]


def _risk_color(risk: str) -> str:
    if "高风险" in risk or "已截止" in risk:
        return RISK_HIGH_COLOR
    if "中风险" in risk:
        return RISK_MEDIUM_COLOR
    if "低风险" in risk:
        return RISK_LOW_COLOR
    return MUTED_COLOR


def _schedule_label(frequency: str | None, send_time: str | None) -> str:
    labels = {"daily": "每日", "weekly": "每周", "monthly": "每月", "once": "单次定时", "minutely": "每分钟演示"}
    if not frequency:
        return "立即执行"
    return f"{labels.get(frequency, frequency)} {send_time or ''}".strip()
