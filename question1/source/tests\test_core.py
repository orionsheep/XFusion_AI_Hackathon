from datetime import date
from pathlib import Path

from docx import Document
import pytest

from bid_aggregator import service
from bid_aggregator.cleaning import deduplicate_records, filter_records
from bid_aggregator.models import AgentStep, AgentTrace, SourceResult, TenderRecord
from bid_aggregator.nlp import parse_query
from bid_aggregator.storage import Storage
from bid_aggregator.word import generate_report


def test_parse_recent_month_query_extracts_four_elements():
    intent = parse_query("最近3个月上海区域内的充电桩招标信息都有哪些，请汇总后每天9:00发送给我", today=date(2026, 5, 17))

    assert intent.keyword == "充电桩"
    assert intent.region == "上海"
    assert intent.start_date == date(2026, 2, 17)
    assert intent.end_date == date(2026, 5, 17)
    assert intent.frequency == "daily"
    assert intent.send_time == "09:00"


def test_parse_named_month_query_without_schedule():
    intent = parse_query("2026年4月份北京充电桩相关的招标信息都有哪些", today=date(2026, 5, 17))

    assert intent.keyword == "充电桩"
    assert intent.region == "北京"
    assert intent.start_date == date(2026, 4, 1)
    assert intent.end_date == date(2026, 4, 30)
    assert intent.frequency is None
    assert intent.send_time is None


def test_parse_named_month_same_day_delivery_time():
    intent = parse_query("2026年4月份上海的充电桩招标信息都有哪些，请汇总后今天9:00发送给我", today=date(2026, 5, 17))

    assert intent.keyword == "充电桩"
    assert intent.region == "上海"
    assert intent.start_date == date(2026, 4, 1)
    assert intent.end_date == date(2026, 4, 30)
    assert intent.frequency == "once"
    assert intent.send_time == "09:00"


def test_parse_recent_month_plain_area_keyword():
    intent = parse_query("最近1个月安徽省区域内的服务器招标信息都有哪些。", today=date(2026, 5, 17))

    assert intent.keyword == "服务器"
    assert intent.region == "安徽"
    assert intent.start_date == date(2026, 4, 17)
    assert intent.end_date == date(2026, 5, 17)


def test_parse_generic_region_tender_queries_keep_generic_keyword():
    tender = parse_query("最近1个月河南招标信息都有哪些", today=date(2026, 5, 18))
    purchase = parse_query("最近1个月河南采购信息都有哪些", today=date(2026, 5, 18))
    server = parse_query("最近1个月河南服务器招标信息都有哪些", today=date(2026, 5, 18))

    assert tender.keyword == "招标"
    assert tender.region == "河南"
    assert purchase.keyword == "采购"
    assert purchase.region == "河南"
    assert server.keyword == "服务器"
    assert server.region == "河南"


def test_parse_region_hierarchy_for_province_city_and_district():
    cases = [
        ("最近1个月浙江服务器采购信息都有哪些", "浙江", None, None, "浙江"),
        ("最近1个月杭州软件招标信息都有哪些", "浙江", "杭州", None, "杭州"),
        ("最近1个月苏州服务器招标信息都有哪些", "江苏", "苏州", None, "苏州"),
        ("最近1个月深圳医疗设备招标信息都有哪些", "广东", "深圳", None, "深圳"),
        ("最近1个月驻马店市服务器招标信息都有哪些", "河南", "驻马店", None, "驻马店"),
        ("最近1个月汝南县服务器招标信息都有哪些", "河南", "驻马店", "汝南县", "汝南县"),
        ("最近1个月浦东新区软件采购信息都有哪些", "上海", "上海", "浦东新区", "浦东新区"),
        ("最近1个月朝阳区物业服务采购信息都有哪些", "北京", "北京", "朝阳区", "朝阳区"),
    ]

    for query, province, city, district, region in cases:
        intent = parse_query(query, today=date(2026, 5, 18))
        assert intent.province == province
        assert intent.city == city
        assert intent.district == district
        assert intent.region == region
        assert intent.keyword in query
        if district == "汝南县":
            assert intent.keyword == "服务器"


def test_parse_colloquial_location_and_project_keyword():
    intent = parse_query("我现在在广东省深圳市，然后想招标一些摩托车项目", today=date(2026, 5, 19))

    assert intent.keyword == "摩托车"
    assert intent.region == "深圳"
    assert intent.province == "广东"
    assert intent.city == "深圳"
    assert intent.district is None


def test_filter_records_keeps_region_source_hits_when_summary_omits_region():
    intent = parse_query("最近1个月河南招标信息都有哪些", today=date(2026, 5, 18))
    record = TenderRecord(
        title="医院综合楼改造项目招标公告",
        publish_date="2026-05-10",
        source="中国采购与招标网",
        url="https://example.com/bid",
        summary="项目已由来源站按地区条件返回，但正文摘要未回显省份。",
    )

    assert filter_records([record], intent) == [record]


def test_run_query_uses_loose_fallback_when_strict_filter_drops_all_raw_hits(tmp_path, monkeypatch):
    raw = TenderRecord(
        title="医院综合楼改造项目招标公告",
        publish_date="2026-05-10",
        source="中国采购与招标网",
        url="https://example.com/bid",
        summary="来源站返回的区域候选，标题和摘要没有目标品类字样。",
    )
    captured = {}

    class FakeSource:
        def safe_fetch(self, intent):
            return SourceResult("中国采购与招标网", [raw])

    def fake_report(intent, records, output_dir, **kwargs):
        path = Path(output_dir) / "fallback.docx"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"docx")
        return path

    def fake_agent(intent, records, config, **kwargs):
        captured["records"] = records
        captured["candidate_records"] = kwargs.get("candidate_records")
        return AgentTrace(enabled=True, model="deepseek-v4-pro", steps=[AgentStep("候选审阅", "完成", "模型已审阅宽松候选。")])

    monkeypatch.setattr(service, "load_config", lambda config_path="config.json": {"output_dir": str(tmp_path), "database": str(tmp_path / "state.db"), "llm": {"enabled": False}})
    monkeypatch.setattr(service, "build_sources", lambda config: [FakeSource()])
    monkeypatch.setattr(service, "generate_report", fake_report)
    monkeypatch.setattr(service, "run_agent_enrichment", fake_agent)

    result = service.run_query("最近1个月河南服务器招标信息都有哪些", today=date(2026, 5, 18))

    assert len(result.records) == 1
    assert result.raw_record_count == 1
    assert result.strict_record_count == 0
    assert result.fallback_record_count == 1
    assert result.used_loose_fallback is True
    assert "宽松匹配，需人工复核" in result.records[0].summary
    assert captured["records"] == result.records
    assert captured["candidate_records"][0].title == raw.title


def test_deduplicate_records_merges_same_title_and_preserves_sources():
    first = TenderRecord(
        title="上海充电桩建设项目招标公告",
        publish_date="2026-04-02",
        source="中国政府采购网",
        url="https://example.com/a",
        summary="正文一",
    )
    second = TenderRecord(
        title="上海充电桩建设项目 招标公告",
        publish_date="2026-04-02",
        source="全国公共资源交易平台",
        url="https://example.com/b",
        summary="正文二",
    )

    records = deduplicate_records([first, second])

    assert len(records) == 1
    assert records[0].source == "中国政府采购网、全国公共资源交易平台"
    assert records[0].source_urls == ["https://example.com/a", "https://example.com/b"]


def test_storage_filters_already_pushed_records(tmp_path):
    storage = Storage(tmp_path / "state.db")
    record = TenderRecord(
        title="安徽服务器采购项目招标公告",
        publish_date="2026-05-01",
        source="中国政府采购网",
        url="https://example.com/server",
        summary="采购服务器",
    )

    assert storage.filter_new_records("task-1", [record]) == [record]
    storage.mark_pushed("task-1", [record])
    assert storage.filter_new_records("task-1", [record]) == []


def test_generate_report_creates_docx_with_query_and_record(tmp_path):
    intent = parse_query("最近1个月安徽省服务器招标信息都有哪些", today=date(2026, 5, 17))
    record = TenderRecord(
        title="安徽服务器采购项目招标公告",
        publish_date="2026-05-01",
        source="中国政府采购网",
        url="https://example.com/server",
        summary="本项目采购服务器及配套服务。",
        attachment_urls=["https://example.com/file.docx"],
        deadline="2026-05-18",
    )

    output = generate_report(
        intent,
        [record],
        tmp_path,
        now="202605171010",
        source_results=[SourceResult("中国政府采购网", [record])],
    )

    assert output.exists()
    assert output.suffix == ".docx"
    assert "最近1个月安徽省服务器招标信息都有哪些" in output.name
    assert output.stat().st_size > 0


def test_generate_report_docx_contains_required_sections_and_evidence(tmp_path):
    intent = parse_query("最近1个月安徽省服务器招标信息都有哪些", today=date(2026, 5, 17))
    record = TenderRecord(
        title="安徽服务器采购项目招标公告",
        publish_date="2026-05-01",
        source="中国招标投标公共服务平台",
        url="https://ctbpsp.com/#/bulletinDetail?uuid=server",
        summary="本项目采购服务器及配套服务，投标截止时间为2026-05-20。",
        attachment_urls=["https://example.com/file.docx"],
        deadline="2026-05-20",
        risk="低风险：距截止 3 天",
        llm_summary="采购服务器及配套服务。",
        llm_risk="截止时间仍需关注。",
        action_suggestion="下载附件复核参数。",
    )
    source_result = SourceResult("中国招标投标公共服务平台", [record])
    agent_trace = AgentTrace(
        enabled=True,
        model="kimi-k2.6",
        summary="服务器类项目需关注截止时间。",
        steps=[AgentStep("公告审阅", "完成", "模型返回结构化审阅结果。")],
    )

    output = generate_report(
        intent,
        [record],
        tmp_path,
        now="202605171010",
        source_results=[source_result],
        agent_trace=agent_trace,
    )
    document = Document(output)
    text = "\n".join(paragraph.text for paragraph in document.paragraphs)
    table_text = "\n".join(cell.text for table in document.tables for row in table.rows for cell in row.cells)
    full_text = f"{text}\n{table_text}"

    assert "查询摘要" in full_text
    assert "来源抓取状态" in full_text
    assert "风险预警" in full_text
    assert "Agent 提示词链路" in full_text
    assert "公告明细" in full_text
    assert "安徽服务器采购项目招标公告" in full_text
    assert "https://example.com/file.docx" in full_text
    assert "https://ctbpsp.com/#/bulletinDetail?uuid=server" in full_text
    assert "原文摘要：本项目采购安徽服务器及配套服务，投标截止时间为2026-05-20。" in full_text


def test_generate_report_uses_intelligence_brief_structure(tmp_path):
    intent = parse_query("最近1个月安徽省服务器招标信息都有哪些", today=date(2026, 5, 17))
    server_record = TenderRecord(
        title="中国电信安徽公司2026年国产化服务器建设项目招标公告",
        publish_date="2026-05-16",
        source="中国招标投标公共服务平台",
        url="https://example.com/anhui-server",
        summary="所属地区：安徽。采购国产化服务器设备，投标截止时间为2026-05-25。",
        deadline="2026-05-25",
        risk="低风险：距截止 8 天",
        llm_summary="国产化服务器建设项目。",
        action_suggestion="下载招标文件并复核技术参数。",
    )
    low_relevance_record = TenderRecord(
        title="安徽鲁控环保有限公司臭氧发生器维修服务采购询价采购公告",
        publish_date="2026-05-07",
        source="中国招标投标公共服务平台",
        url="https://example.com/anhui-ozone",
        summary="所属地区：安徽。臭氧发生器维修服务采购。",
        deadline="2026-05-11",
        risk="已截止 6 天",
    )

    output = generate_report(
        intent,
        [server_record, low_relevance_record],
        tmp_path,
        now="202605171010",
        source_results=[SourceResult("中国招标投标公共服务平台", [server_record, low_relevance_record])],
    )
    document = Document(output)
    full_text = _docx_text(document)

    assert "情报摘要" in full_text
    assert "优先关注清单" in full_text
    assert "来源与证据可信度" in full_text
    assert "高相关公告详情" in full_text
    assert "待复核候选附录" in full_text
    assert "https://example.com/anhui-server" in full_text
    assert "https://example.com/anhui-ozone" in full_text
    assert not any(len(table.rows) == 6 and len(table.columns) == 2 for table in document.tables)


def test_generate_report_separates_low_relevance_candidates_into_appendix(tmp_path):
    intent = parse_query("最近1个月安徽省服务器招标信息都有哪些", today=date(2026, 5, 17))
    high = TenderRecord(
        title="安徽大学EDA仿真服务器采购项目公开招标公告",
        publish_date="2026-05-10",
        source="安徽政府采购网",
        url="https://example.com/high",
        summary="所属地区：安徽。采购EDA仿真服务器。",
        deadline="2026-05-21",
        risk="中风险：距截止 4 天",
    )
    low = TenderRecord(
        title="安徽某单位健身器材采购项目竞争性磋商公告",
        publish_date="2026-05-06",
        source="安徽政府采购网",
        url="https://example.com/low",
        summary="所属地区：安徽。采购健身器材一批。",
        deadline="2026-05-20",
        risk="高风险：距截止仅 3 天",
    )

    output = generate_report(
        intent,
        [high, low],
        tmp_path,
        now="202605171010",
        source_results=[SourceResult("安徽政府采购网", [high, low], authority_tier="地方官方", coverage="安徽")],
    )
    document = Document(output)
    full_text = _docx_text(document)
    main_section = full_text.split("高相关公告详情", 1)[1].split("待复核候选附录", 1)[0]
    appendix_section = full_text.split("待复核候选附录", 1)[1]

    assert "安徽大学EDA仿真服务器采购项目公开招标公告" in main_section
    assert "安徽某单位健身器材采购项目竞争性磋商公告" not in main_section
    assert "安徽某单位健身器材采购项目竞争性磋商公告" in appendix_section
    assert "待复核原因" in appendix_section
    assert "关键词" in appendix_section


def test_generate_report_top_pick_prefers_actionable_tender_over_contract_and_intent(tmp_path):
    intent = parse_query("最近1个月安徽省服务器招标信息都有哪些", today=date(2026, 5, 17))
    contract = TenderRecord(
        title="安徽医科大学第一附属医院人工智能算力服务器项目采购合同公告",
        publish_date="2026-05-16",
        source="安徽政府采购网",
        url="https://example.com/contract",
        summary="所属地区：安徽。服务器采购合同公告，已完成合同签订。",
        risk="需人工确认截止时间",
    )
    intent_notice = TenderRecord(
        title="安徽省立医院2026年5月服务器政府采购意向",
        publish_date="2026-05-15",
        source="安徽政府采购网",
        url="https://example.com/intent",
        summary="所属地区：安徽。服务器采购意向，后续可能发布正式采购公告。",
        risk="需人工确认截止时间",
    )
    active = TenderRecord(
        title="安徽大学EDA仿真服务器采购项目公开招标公告",
        publish_date="2026-05-10",
        source="安徽政府采购网",
        url="https://example.com/active",
        summary="所属地区：安徽。采购EDA仿真服务器，投标截止时间为2026-05-25。",
        deadline="2026-05-25",
        risk="低风险：距截止 8 天",
    )

    output = generate_report(
        intent,
        [contract, intent_notice, active],
        tmp_path,
        now="202605171010",
        source_results=[SourceResult("安徽政府采购网", [contract, intent_notice, active], authority_tier="省级官方", coverage="安徽")],
    )
    document = Document(output)
    full_text = _docx_text(document)
    decision_page = full_text.split("机会分层", 1)[0]

    assert "首选项目" in full_text
    assert "安徽大学EDA仿真服务器采购项目公开招标公告" in decision_page
    assert "安徽医科大学第一附属医院人工智能算力服务器项目采购合同公告" not in decision_page
    assert "安徽省立医院2026年5月服务器政府采购意向" not in decision_page
    assert "可跟进机会" in full_text
    assert "线索/归档附录" in full_text


def test_generate_report_has_no_top_pick_when_only_pipeline_or_archive_notices(tmp_path):
    intent = parse_query("最近1个月安徽省服务器招标信息都有哪些", today=date(2026, 5, 17))
    contract = TenderRecord(
        title="安徽医科大学第一附属医院人工智能算力服务器项目采购合同公告",
        publish_date="2026-05-16",
        source="安徽政府采购网",
        url="https://example.com/contract",
        summary="所属地区：安徽。服务器采购合同公告，已完成合同签订。",
    )
    intent_notice = TenderRecord(
        title="安徽省立医院2026年5月服务器政府采购意向",
        publish_date="2026-05-15",
        source="安徽政府采购网",
        url="https://example.com/intent",
        summary="所属地区：安徽。服务器采购意向，后续可能发布正式采购公告。",
    )

    output = generate_report(
        intent,
        [contract, intent_notice],
        tmp_path,
        now="202605171010",
        source_results=[SourceResult("安徽政府采购网", [contract, intent_notice], authority_tier="省级官方", coverage="安徽")],
    )
    full_text = _docx_text(Document(output))

    assert "本次没有适合立即投标准备的首选项目" in full_text
    assert "线索/归档附录" in full_text
    assert "采购意向" in full_text
    assert "合同/结果归档" in full_text


def test_generate_report_keeps_change_notice_out_of_top_pick_by_default(tmp_path):
    intent = parse_query("最近1个月安徽省服务器招标信息都有哪些", today=date(2026, 5, 17))
    change_notice = TenderRecord(
        title="安徽大学EDA仿真服务器采购项目更正公告",
        publish_date="2026-05-16",
        source="安徽政府采购网",
        url="https://example.com/change",
        summary="所属地区：安徽。对服务器采购项目采购文件部分内容进行更正，需关联原采购公告后判断影响。",
        risk="低风险：距截止 8 天",
    )

    output = generate_report(
        intent,
        [change_notice],
        tmp_path,
        now="202605171010",
        source_results=[SourceResult("安徽政府采购网", [change_notice], authority_tier="省级官方", coverage="安徽")],
    )
    full_text = _docx_text(Document(output))
    decision_page = full_text.split("机会分层", 1)[0]

    assert "本次没有适合立即投标准备的首选项目" in decision_page
    assert "安徽大学EDA仿真服务器采购项目更正公告" not in decision_page
    assert "更正/澄清" in full_text
    assert "线索/归档附录" in full_text


def test_generate_report_keeps_agent_failure_out_of_decision_page(tmp_path):
    intent = parse_query("最近1个月安徽省服务器招标信息都有哪些", today=date(2026, 5, 17))
    record = TenderRecord(
        title="安徽大学EDA仿真服务器采购项目公开招标公告",
        publish_date="2026-05-10",
        source="安徽政府采购网",
        url="https://example.com/active",
        summary="所属地区：安徽。采购EDA仿真服务器，投标截止时间为2026-05-25。",
        deadline="2026-05-25",
        risk="低风险：距截止 8 天",
    )
    trace = AgentTrace(
        enabled=True,
        model="deepseek-v4-pro",
        error="HTTPError: 502 Server Error: Bad Gateway",
        steps=[AgentStep("模型审阅", "失败", "HTTPError: 502 Server Error: Bad Gateway")],
    )

    output = generate_report(
        intent,
        [record],
        tmp_path,
        now="202605171010",
        source_results=[SourceResult("安徽政府采购网", [record], authority_tier="省级官方", coverage="安徽")],
        agent_trace=trace,
    )
    full_text = _docx_text(Document(output))
    decision_page = full_text.split("运行附录", 1)[0]

    assert "模型未参与，本报告采用规则复核" in decision_page
    assert "502" not in decision_page
    assert "Bad Gateway" not in decision_page
    assert "502" in full_text.split("运行附录", 1)[1]


def _docx_text(document: Document) -> str:
    paragraph_text = "\n".join(paragraph.text for paragraph in document.paragraphs)
    table_text = "\n".join(cell.text for table in document.tables for row in table.rows for cell in row.cells)
    return f"{paragraph_text}\n{table_text}"


def test_run_query_raises_when_llm_enabled_but_api_key_missing(tmp_path, monkeypatch):
    monkeypatch.setattr(
        service,
        "load_config",
        lambda config_path="config.json": {
            "output_dir": str(tmp_path),
            "database": str(tmp_path / "state.db"),
            "llm": {
                "enabled": True,
                "api_key_env": "HACKATHON_API_KEY",
                "api_key": "",
                "api_key_file": "",
            },
        },
    )

    with pytest.raises(RuntimeError, match="API Key"):
        service.run_query("server bidding in henan", today=date(2026, 5, 18))
