import threading
import time

from backend.app.config import Settings
from backend.app.db import connect, init_db
from backend.app.models import PageRecord
from backend.app.services.workspace import WorkspaceService, _short_answer


class FakeLlmClient:
    def __init__(self, answer="根据证据，FusionDirector的故障诊断准确率是96%。", error=None):
        self.answer = answer
        self.error = error
        self.calls = []

    def complete(self, **kwargs):
        self.calls.append(kwargs)
        if self.error:
            raise self.error
        return self.answer


def _service(tmp_path):
    db_path = tmp_path / "app.db"
    init_db(db_path)
    return WorkspaceService(connect(db_path), tmp_path)


def _service_with_llm(tmp_path, llm_client):
    db_path = tmp_path / "app.db"
    init_db(db_path)
    return WorkspaceService(connect(db_path), tmp_path, llm_client=llm_client)


def _service_with_settings(tmp_path, settings, llm_client=None):
    db_path = tmp_path / "app.db"
    init_db(db_path)
    return WorkspaceService(connect(db_path), tmp_path, settings=settings, llm_client=llm_client)


def test_workspace_indexes_searches_and_answers(tmp_path):
    service = _service(tmp_path)
    service.add_document_pages(
        filename="demo.pdf",
        source_path=tmp_path / "demo.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="demo.pdf",
                page=1,
                kind="pdf",
                title="FusionDirector",
                text="FusionDirector 智能维护故障诊断准确率高达96%，部署效率提升10倍。",
            ),
            PageRecord(
                doc_id="demo.pdf",
                page=2,
                kind="pdf",
                title="Other",
                text="这一页讨论其他产品。",
            ),
        ],
    )

    dashboard = service.dashboard()
    assert dashboard["documentsTotal"] == 1
    assert dashboard["pagesIndexed"] == 2
    assert service.conn.execute("select count(*) from chunks").fetchone()[0] > 0
    assert service.conn.execute("select count(*) from facts where value = '96%'").fetchone()[0] == 1

    hits = service.search("FusionDirector的故障诊断准确率是多少？")
    assert hits[0]["docId"] == "demo.pdf"
    assert hits[0]["page"] == 1
    assert "96%" in hits[0]["quote"]

    answer = service.answer_question(
        {
            "id": 1,
            "questionType": "short_answer",
            "question": "FusionDirector的故障诊断准确率是多少？",
            "options": "",
        }
    )
    assert answer["modelAnswer"] == "96%"
    assert answer["status"] == "success"
    assert answer["evidence"][0]["docId"] == "demo.pdf"
    assert answer["llmStatus"] == "disabled"
    assert answer["retrievalTrace"]["evidenceCount"] >= 1
    assert "demo.pdf" in answer["retrievalTrace"]["documentsUsed"]
    assert set(answer["retrievalTrace"]["sourceTypes"]).issubset({"page", "chunk", "fact"})


def test_search_includes_chunk_and_fact_level_hits(tmp_path):
    service = _service(tmp_path)
    service.add_document_pages(
        filename="demo.pdf",
        source_path=tmp_path / "demo.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="demo.pdf",
                page=1,
                kind="pdf",
                title="FusionDirector",
                text="背景信息较长。FusionDirector 智能维护功能可实现预诊愈一体化，故障诊断准确率高达96%，部署效率提升10倍。",
            )
        ],
    )

    hits = service.search("FusionDirector的故障诊断准确率是多少？", limit=5)

    assert any(hit.get("sourceType") == "fact" and hit["quote"].endswith("96%") for hit in hits)
    assert any(hit.get("sourceType") == "chunk" and "故障诊断准确率高达96%" in hit["quote"] for hit in hits)


def test_workspace_indexes_structured_table_rows_as_chunks_and_facts(tmp_path):
    service = _service(tmp_path)
    service.add_document_pages(
        filename="cool.pptx",
        source_path=tmp_path / "cool.pptx",
        kind="pptx",
        pages=[
            PageRecord(
                doc_id="cool.pptx",
                page=1,
                kind="pptx",
                title="FusionCool 技术规格",
                text="FusionCool 技术规格表",
                tables=[
                    {
                        "rows": [
                            ["型号", "一次侧循环流量", "换热能力"],
                            ["FusionCool 300-470-D", "470 LPM", "300 kW"],
                            ["FusionCool 300-500-S", "500 LPM", "300 kW"],
                        ]
                    }
                ],
            )
        ],
    )

    table_chunk_count = service.conn.execute(
        "select count(*) from chunks where chunk_text like '%一次侧循环流量=470 LPM%'"
    ).fetchone()[0]
    table_fact = service.conn.execute(
        "select subject, predicate, value, context from facts where value = '470LPM'"
    ).fetchone()

    assert table_chunk_count == 1
    assert table_fact["subject"] == "FusionCool 300-470-D"
    assert table_fact["predicate"] == "一次侧循环流量"
    assert "型号=FusionCool 300-470-D" in table_fact["context"]

    answer = service.answer_question(
        {
            "questionType": "short_answer",
            "question": "FusionCool 300-470-D的一次侧循环流量是多少？",
            "options": "",
        }
    )

    assert answer["modelAnswer"] == "470LPM"


def test_search_uses_semantic_synonyms_for_chunk_recall(tmp_path):
    service = _service(tmp_path)
    service.add_document_pages(
        filename="demo.pdf",
        source_path=tmp_path / "demo.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="demo.pdf",
                page=1,
                kind="pdf",
                title="FusionDirector",
                text="FusionDirector 智能维护功能可实现预诊愈一体化，故障诊断准确率高达96%。",
            )
        ],
    )

    hits = service.search("运维诊断精度是多少？", limit=5)

    assert hits
    assert hits[0]["page"] == 1
    assert any(hit.get("sourceType") in {"chunk", "fact"} for hit in hits)


def test_search_prefilters_large_corpus_before_semantic_scoring(tmp_path, monkeypatch):
    service = _service(tmp_path)
    pages = [
        PageRecord(
            doc_id="demo.pdf",
            page=index + 1,
            kind="pdf",
            title=f"普通页面 {index + 1}",
            text=f"普通页面 {index + 1} 只包含年份 2026 年和流程说明。",
        )
        for index in range(60)
    ]
    pages.append(
        PageRecord(
            doc_id="demo.pdf",
            page=61,
            kind="pdf",
            title="FusionDirector",
            text="FusionDirector 智能维护功能可实现预诊愈一体化，故障诊断准确率高达96%。",
        )
    )
    service.add_document_pages("demo.pdf", tmp_path / "demo.pdf", "pdf", pages)

    calls = 0

    def counting_semantic_score(query, text):
        nonlocal calls
        calls += 1
        from backend.app.services.semantic import semantic_score

        return semantic_score(query, text)

    monkeypatch.setattr("backend.app.services.workspace.semantic_score", counting_semantic_score)

    hits = service.search("运维诊断精度是多少？", limit=5)

    assert hits
    assert hits[0]["page"] == 61
    assert calls < 80


def test_textual_search_skips_numeric_fact_scoring(tmp_path, monkeypatch):
    service = _service(tmp_path)
    pages = [
        PageRecord(
            doc_id="ibmc.pdf",
            page=index + 1,
            kind="pdf",
            title="iBMC 功能",
            text=f"iBMC 普通管理功能说明，事件编号 {1000 + index}，支持常规日志查看。",
        )
        for index in range(40)
    ]
    pages.append(
        PageRecord(
            doc_id="ibmc.pdf",
            page=41,
            kind="pdf",
            title="iBMC 故障检测",
            text="iBMC能够检测内存故障、CPU故障、硬盘故障并进行告警。",
        )
    )
    service.add_document_pages("ibmc.pdf", tmp_path / "ibmc.pdf", "pdf", pages)

    calls = 0

    def counting_semantic_score(query, text):
        nonlocal calls
        calls += 1
        from backend.app.services.semantic import semantic_score

        return semantic_score(query, text)

    monkeypatch.setattr("backend.app.services.workspace.semantic_score", counting_semantic_score)

    hits = service.search("iBMC能够检测的故障类型有哪些？", limit=5)

    assert hits
    assert hits[0]["page"] == 41
    assert calls < 100


def test_choice_option_expansion_avoids_repeated_fact_scoring(tmp_path, monkeypatch):
    service = _service(tmp_path)
    pages = [
        PageRecord(
            doc_id="server.pdf",
            page=index + 1,
            kind="pdf",
            title="服务器规格",
            text=f"服务器规格页面 {index + 1}，支持容量 {index + 1} GB，功耗 {100 + index} W。",
        )
        for index in range(50)
    ]
    pages.append(
        PageRecord(
            doc_id="server.pdf",
            page=51,
            kind="pdf",
            title="目标服务器规格",
            text="目标服务器最大支持128 GB内存，并提供4个NVMe硬盘槽位。",
        )
    )
    service.add_document_pages("server.pdf", tmp_path / "server.pdf", "pdf", pages)

    fact_calls = 0
    original_fact_candidates = WorkspaceService._fact_candidates

    def counting_fact_candidates(self, query, page_ids=None):
        nonlocal fact_calls
        fact_calls += 1
        return original_fact_candidates(self, query, page_ids)

    monkeypatch.setattr(WorkspaceService, "_fact_candidates", counting_fact_candidates)

    answer = service.answer_question(
        {
            "questionType": "single_choice",
            "question": "目标服务器最大支持多少内存？",
            "options": ["64 GB", "128 GB", "256 GB", "512 GB"],
        }
    )

    assert answer["status"] == "success"
    assert fact_calls == 1


def test_generic_chinese_query_does_not_prefilter_to_wrong_whitepaper(tmp_path):
    service = _service(tmp_path)
    service.add_document_pages(
        filename="ibmc.pdf",
        source_path=tmp_path / "ibmc.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="ibmc.pdf",
                page=1,
                kind="pdf",
                title="服务器 iBMC 智能管理系统 白皮书",
                text="服务器 iBMC 智能管理系统 白皮书 文档版本 14 发布日期 2026-03-17。",
            ),
            PageRecord(
                doc_id="ibmc.pdf",
                page=2,
                kind="pdf",
                title="产品安全白皮书",
                text="这份白皮书系统梳理了产品安全方面的核心能力。",
            ),
        ],
    )

    answer = service.answer_question({"questionType": "short_answer", "question": "这份白皮书的文档版本是什么？", "options": ""})

    assert answer["modelAnswer"] == "14"
    assert answer["evidence"][0]["page"] == 1


def test_single_choice_prefers_option_tied_to_question_relation(tmp_path):
    service = _service(tmp_path)
    service.add_document_pages(
        filename="sustainability.pdf",
        source_path=tmp_path / "sustainability.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="sustainability.pdf",
                page=17,
                kind="pdf",
                title="商业道德培训",
                text="报告期内，超聚变共开展 28 次面向员工、9 次面向合作伙伴的商业道德相关培训。",
            )
        ],
    )

    answer = service.answer_question(
        {
            "questionType": "single_choice",
            "question": "根据文本内容，超聚变在报告期内共开展了几次面向员工的商业道德相关培训？",
            "options": ["9次", "28次", "18次", "37次"],
        }
    )

    assert answer["modelAnswer"] == "B"


def test_multiple_choice_matches_core_phrase_when_intro_verb_differs(tmp_path):
    service = _service(tmp_path)
    service.add_document_pages(
        filename="sustainability.pdf",
        source_path=tmp_path / "sustainability.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="sustainability.pdf",
                page=5,
                kind="pdf",
                title="生态建设",
                text="在生态建设，超聚变秉承“同信念、创价值、共成长”的合作理念，积极推动产业创新发展。",
            )
        ],
    )

    answer = service.answer_question(
        {
            "questionType": "multiple_choice",
            "question": "根据文本内容，超聚变的合作伙伴赋能理念包括哪些？",
            "options": [
                "坚持同信念、创价值、共成长的合作理念",
                "坚持技术垄断保护原则",
                "坚持封闭合作模式",
            ],
        }
    )

    assert answer["modelAnswer"] == ["A"]


def test_single_choice_prefers_target_year_near_vision_marker(tmp_path):
    service = _service(tmp_path)
    service.add_document_pages(
        filename="sustainability.pdf",
        source_path=tmp_path / "sustainability.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="sustainability.pdf",
                page=10,
                kind="pdf",
                title="可持续发展战略框架",
                text="超聚变可持续发展战略框架：愿景 到 2030 年成为可持续发展表现领先全球同业的算力科技企业。",
            ),
            PageRecord(
                doc_id="sustainability.pdf",
                page=43,
                kind="pdf",
                title="绿色低碳循环发展战略",
                text="公司制定了绿色低碳循环发展战略（2022-2025），用于推进运营实践。",
            ),
        ],
    )

    answer = service.answer_question(
        {
            "questionType": "single_choice",
            "question": "超聚变的可持续发展战略目标设定于哪一年？",
            "options": ["2024年", "2025年", "2030年", "本世纪中叶"],
        }
    )

    assert answer["modelAnswer"] == "C"


def test_batch_context_resolves_deictic_server_questions(tmp_path):
    service = _service(tmp_path)
    service.add_document_pages(
        filename="manual.pdf",
        source_path=tmp_path / "manual.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="manual.pdf",
                page=1,
                kind="pdf",
                title="DH120E V7",
                text="DH120E V7是针对云计算推出的新一代1U2路液冷服务器。最大支持32个DDR5内存条。",
            )
        ],
    )

    result = service.fill_tasks(
        {
            "tasks": [
                {"id": 1, "questionType": "short_answer", "question": "DH120E V7是一款什么类型的服务器？"},
                {"id": 2, "questionType": "short_answer", "question": "该服务器最大支持多少个DDR5内存条？"},
            ]
        }
    )

    assert result["tasks"][1]["modelAnswer"] == "32个"


def test_true_false_detects_numeric_and_negation_contradictions(tmp_path):
    service = _service(tmp_path)
    service.add_document_pages(
        filename="manual.pdf",
        source_path=tmp_path / "manual.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="manual.pdf",
                page=1,
                kind="pdf",
                title="版权和规格",
                text="任何单位和个人不得擅自摘抄、复制本手册内容。G5500 V6支持24个2.5/3.5英寸硬盘，其中最多4个NVMe盘。",
            )
        ],
    )

    negation = service.answer_question(
        {"questionType": "true_false", "question": "任何单位和个人可以不经授权擅自摘抄复制本手册内容"}
    )
    numeric = service.answer_question(
        {"questionType": "true_false", "question": "G5500 V6支持24个2.5/3.5英寸硬盘，其中最多支持8个NVMe盘"}
    )

    assert negation["modelAnswer"] == "❌"
    assert numeric["modelAnswer"] == "❌"


def test_single_choice_negative_question_selects_unsupported_option(tmp_path):
    service = _service(tmp_path)
    service.add_document_pages(
        filename="manual.pdf",
        source_path=tmp_path / "manual.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="manual.pdf",
                page=1,
                kind="pdf",
                title="2258 V7 智能运维",
                text="2258 V7智能运维：版本自动推送，无接触升级，升级效率提升20倍；75%工具化，流水线式部署，部署效率提升10倍；纳管所有厂商服务器，资产位置自动识别，盘点准确率100%。",
            )
        ],
    )

    answer = service.answer_question(
        {
            "questionType": "single_choice",
            "question": "关于2258 V7智能运维的描述，以下哪项是错误的？",
            "options": ["升级效率提升20倍", "部署效率提升10倍", "盘点准确率100%", "仅支持单一厂商服务器管理"],
        }
    )

    assert answer["modelAnswer"] == "D"


def test_table_aligned_choice_uses_model_column(tmp_path):
    service = _service(tmp_path)
    service.add_document_pages(
        filename="cool.pdf",
        source_path=tmp_path / "cool.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="cool.pdf",
                page=1,
                kind="pdf",
                title="技术规格 型号 FusionCool 200-320-S FusionCool 300-470-D FusionCool 300-500-S",
                text="型号 FusionCool 200-320-S FusionCool 300-470-D FusionCool 300-500-S 换热能力 kW 200 300 300 一次侧 循环流量 LPM 320 470 500",
            )
        ],
    )

    answer = service.answer_question(
        {
            "questionType": "single_choice",
            "question": "根据型号对比表，FusionCool 300-470-D的一次侧循环流量是多少LPM？",
            "options": ["320", "470", "500", "320或470"],
        }
    )

    assert answer["modelAnswer"] == "B"


def test_workspace_fills_benchmark_tasks(tmp_path):
    service = _service(tmp_path)
    service.add_document_pages(
        filename="demo.pdf",
        source_path=tmp_path / "demo.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="demo.pdf",
                page=1,
                kind="pdf",
                title="FusionDirector",
                text="FusionDirector 智能维护的故障诊断准确率达到96%。",
            )
        ],
    )

    result = service.fill_tasks(
        {
            "teamId": "demo",
            "tasks": [
                {
                    "id": 1,
                    "questionType": "short_answer",
                    "question": "FusionDirector的故障诊断准确率是多少？",
                    "options": "",
                    "modelAnswer": "",
                    "evidence": [],
                    "confidence": None,
                    "status": "",
                    "latencyMs": None,
                }
            ],
        }
    )

    task = result["tasks"][0]
    assert task["modelAnswer"] == "96%"
    assert task["status"] == "success"
    assert task["latencyMs"] >= 0


def test_insight_pack_summarizes_index_and_suggests_questions(tmp_path):
    service = _service(tmp_path)
    service.add_document_pages(
        filename="demo.pdf",
        source_path=tmp_path / "demo.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="demo.pdf",
                page=1,
                kind="pdf",
                title="FusionDirector",
                text="FusionDirector 智能维护故障诊断准确率高达96%，部署效率提升10倍。",
                visual_caption="包含趋势图和关键指标。",
            )
        ],
    )

    insight = service.insight_pack()

    assert insight["summary"]["documentsTotal"] == 1
    assert insight["sourceCoverage"]["pages"] == 1
    assert insight["sourceCoverage"]["chunks"] > 0
    assert insight["sourceCoverage"]["facts"] > 0
    assert insight["evidenceHealth"]["hasVisualSignals"] is True
    assert insight["suggestedQuestions"]


def test_workspace_uses_page_title_as_display_name_for_garbled_filenames(tmp_path):
    service = _service(tmp_path)
    service.add_document_pages(
        filename="2026-2030 ȫ�����첼����.pdf",
        source_path=tmp_path / "garbled.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="garbled.pdf",
                page=1,
                kind="pdf",
                title="2026-2030 全球制造布局与 AI 驱动产线优化路线图",
                text="第一页标题可以作为用户可读的文档名。",
            )
        ],
    )

    document = service.documents()[0]
    assert document["filename"] == "2026-2030 ȫ�����첼����.pdf"
    assert document["displayName"] == "2026-2030 全球制造布局与 AI 驱动产线优化路线图"

    hit = service.search("全球制造布局")
    assert hit[0]["docId"] == "2026-2030 全球制造布局与 AI 驱动产线优化路线图"


def test_short_answer_prefers_number_near_question_metric():
    answer = _short_answer(
        "FusionDirector的故障诊断准确率是多少？",
        [
            "FusionDirector 集群管理系统使得单机柜上架率达20%，有效提升单机柜算力供应能力。",
            "智能维护功能可实现预诊愈一体化，故障诊断准确率高达96%。",
        ],
    )

    assert answer == "96%"


def test_single_choice_scores_each_option_against_all_hits(tmp_path):
    service = _service(tmp_path)
    service.add_document_pages(
        filename="fusion.pdf",
        source_path=tmp_path / "fusion.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="fusion.pdf",
                page=1,
                kind="pdf",
                title="FusionDirector",
                text="FusionDirector 智能维护故障诊断准确率指标说明，同时智能部署的部署效率提升10倍。",
            ),
            PageRecord(
                doc_id="fusion.pdf",
                page=2,
                kind="pdf",
                title="智能维护",
                text="巡检结果显示，智能维护的故障诊断准确率达到96%。",
            ),
        ],
    )

    answer = service.answer_question(
        {
            "id": 10,
            "questionType": "single_choice",
            "question": "FusionDirector智能维护的故障诊断准确率是多少？",
            "options": ["85%", "96%", "10倍", "20%"],
        }
    )

    assert answer["modelAnswer"] == "B"


def test_multiple_choice_combines_option_evidence_from_separate_hits(tmp_path):
    service = _service(tmp_path)
    service.add_document_pages(
        filename="materials.pdf",
        source_path=tmp_path / "materials.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="materials.pdf",
                page=1,
                kind="pdf",
                title="在线监测",
                text="二维材料在线监测技术路线概览，覆盖层数、晶界和应变等质量指标。",
            ),
            PageRecord(
                doc_id="materials.pdf",
                page=2,
                kind="pdf",
                title="光谱与形貌",
                text="在线监测技术包括 Raman光谱 和 AFM直接测量，用于层数与表面形貌判定。",
            ),
            PageRecord(
                doc_id="materials.pdf",
                page=3,
                kind="pdf",
                title="非线性光学",
                text="SHG 对奇偶层敏感，也是二维材料在线监测技术之一。",
            ),
        ],
    )

    answer = service.answer_question(
        {
            "id": 11,
            "questionType": "multiple_choice",
            "question": "以下哪些属于二维材料在线监测技术？",
            "options": ["Raman光谱", "AFM直接测量", "蒸汽轮机", "SHG"],
        }
    )

    assert answer["modelAnswer"] == ["A", "B", "D"]


def test_short_answer_preserves_comparators_near_relevant_metric():
    answer = _short_answer(
        "2025年CVD良率是多少？",
        ["良率提升路径：2019年 <50% -> 2025年 CVD >85%，TMDs >70%。"],
    )

    assert answer == ">85%"


def test_short_answer_preserves_plain_currency_target():
    answer = _short_answer(
        "预计2030年8英寸晶圆成本目标是多少？",
        ["成本控制：石墨烯晶圆成本2019-2025年下降约40%，预计2030年8英寸 <$500。"],
    )

    assert answer == "<$500"


def test_short_answer_handles_chinese_chapter_count(tmp_path):
    service = _service(tmp_path)
    service.add_document_pages(
        filename="园冶.pdf",
        source_path=tmp_path / "园冶.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="园冶.pdf",
                page=4,
                kind="pdf",
                title="1.1 游戏定位",
                text="项目以明代造园家计成所著《园冶》为文化根基，将相地、理水、掇山、兴造、借景的造园步骤转译为五个章节。",
            )
        ],
    )

    answer = service.answer_question({"questionType": "short_answer", "question": "园冶有几章？", "options": ""})

    assert answer["status"] == "success"
    assert answer["modelAnswer"] == "五个章节"


def test_answer_question_uses_llm_when_enabled_and_passes_retrieved_evidence(tmp_path):
    llm = FakeLlmClient()
    service = _service_with_llm(tmp_path, llm)
    service.add_document_pages(
        filename="demo.pdf",
        source_path=tmp_path / "demo.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="demo.pdf",
                page=1,
                kind="pdf",
                title="FusionDirector",
                text="FusionDirector 智能维护功能可实现预诊愈一体化，故障诊断准确率高达96%。",
            )
        ],
    )

    answer = service.answer_question(
        {
            "id": 20,
            "questionType": "open_ended",
            "question": "请说明FusionDirector的智能维护能力。",
            "options": "",
            "llm": {
                "enabled": True,
                "baseUrl": "http://example.test/v1",
                "apiKey": "secret",
                "model": "kimi-k2.6",
                "timeoutSeconds": 18,
                "maxRetries": 1,
            },
        }
    )

    assert answer["answerMode"] == "llm"
    assert answer["llmStatus"] == "called"
    assert answer["llmModel"] == "kimi-k2.6"
    assert "96%" in answer["modelAnswer"]
    assert llm.calls
    assert llm.calls[0]["base_url"] == "http://example.test/v1"
    assert llm.calls[0]["api_key"] == "secret"
    assert llm.calls[0]["timeout_seconds"] == 18
    assert llm.calls[0]["max_retries"] == 1
    prompt = llm.calls[0]["messages"][-1]["content"]
    assert "故障诊断准确率高达96%" in prompt
    assert "请说明FusionDirector的智能维护能力" in prompt


def test_open_ended_llm_answer_keeps_exact_evidence_terms(tmp_path):
    llm = FakeLlmClient(answer="它具备自动诊断能力。")
    service = _service_with_llm(tmp_path, llm)
    service.add_document_pages(
        filename="demo.pdf",
        source_path=tmp_path / "demo.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="demo.pdf",
                page=1,
                kind="pdf",
                title="FusionDirector",
                text="FusionDirector 智能维护功能可实现预诊愈一体化，故障诊断准确率高达96%，部署效率提升10倍。",
            )
        ],
    )

    answer = service.answer_question(
        {
            "questionType": "open_ended",
            "question": "请说明FusionDirector的智能维护能力和效率指标。",
            "options": "",
            "llm": {
                "enabled": True,
                "baseUrl": "http://example.test/v1",
                "apiKey": "secret",
                "model": "kimi-k2.6",
            },
        }
    )

    assert "预诊愈一体化" in answer["modelAnswer"]
    assert "96%" in answer["modelAnswer"]


def test_answer_question_normalizes_llm_choice_output(tmp_path):
    llm = FakeLlmClient(answer="答案：B。依据证据，部署效率提升10倍。")
    service = _service_with_llm(tmp_path, llm)
    service.add_document_pages(
        filename="demo.pdf",
        source_path=tmp_path / "demo.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="demo.pdf",
                page=1,
                kind="pdf",
                title="FusionDirector",
                text="FusionDirector 智能部署采用流水线式部署，部署效率提升10倍。",
            )
        ],
    )

    answer = service.answer_question(
        {
            "questionType": "single_choice",
            "question": "FusionDirector智能部署效率提升多少？",
            "options": '["5倍","10倍","20倍"]',
            "llm": {"enabled": True, "baseUrl": "http://example.test/v1", "apiKey": "secret", "model": "kimi-k2.6"},
        }
    )

    assert answer["answerMode"] == "llm"
    assert answer["modelAnswer"] == "B"


def test_answer_question_normalizes_llm_multiple_choice_output(tmp_path):
    llm = FakeLlmClient(answer="正确选项为 A、C。B 与证据不一致。")
    service = _service_with_llm(tmp_path, llm)
    service.add_document_pages(
        filename="demo.pdf",
        source_path=tmp_path / "demo.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="demo.pdf",
                page=1,
                kind="pdf",
                title="FusionDirector",
                text="FusionDirector 支持智能维护和智能发现，不包含离线手工盘点。",
            )
        ],
    )

    answer = service.answer_question(
        {
            "questionType": "multiple_choice",
            "question": "FusionDirector支持哪些能力？",
            "options": '["智能维护","离线手工盘点","智能发现"]',
            "llm": {"enabled": True, "baseUrl": "http://example.test/v1", "apiKey": "secret", "model": "kimi-k2.6"},
        }
    )

    assert answer["answerMode"] == "llm"
    assert answer["modelAnswer"] == ["A", "C"]


def test_answer_question_normalizes_llm_true_false_and_short_answer(tmp_path):
    llm = FakeLlmClient(answer="答案：❌。证据只说明准确率为96%，不是90%。")
    service = _service_with_llm(tmp_path, llm)
    service.add_document_pages(
        filename="demo.pdf",
        source_path=tmp_path / "demo.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="demo.pdf",
                page=1,
                kind="pdf",
                title="FusionDirector",
                text="FusionDirector 智能维护故障诊断准确率高达96%。",
            )
        ],
    )

    answer = service.answer_question(
        {
            "questionType": "true_false",
            "question": "FusionDirector的故障诊断准确率为90%。",
            "options": "",
            "llm": {"enabled": True, "baseUrl": "http://example.test/v1", "apiKey": "secret", "model": "kimi-k2.6"},
        }
    )

    assert answer["modelAnswer"] == "❌"

    llm.answer = "根据证据，答案是：96%。"
    answer = service.answer_question(
        {
            "questionType": "short_answer",
            "question": "FusionDirector的故障诊断准确率是多少？",
            "options": "",
            "llm": {"enabled": True, "baseUrl": "http://example.test/v1", "apiKey": "secret", "model": "kimi-k2.6"},
        }
    )

    assert answer["modelAnswer"] == "96%"


def test_smart_routing_skips_llm_for_confident_single_choice(tmp_path):
    llm = FakeLlmClient(answer="错误答案")
    service = _service_with_llm(tmp_path, llm)
    service.add_document_pages(
        filename="demo.pdf",
        source_path=tmp_path / "demo.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="demo.pdf",
                page=1,
                kind="pdf",
                title="FusionDirector",
                text="FusionDirector 智能部署采用流水线式部署，部署效率提升10倍。",
            )
        ],
    )

    answer = service.answer_question(
        {
            "questionType": "single_choice",
            "question": "FusionDirector智能部署效率提升多少？",
            "options": '["5倍","10倍","20倍"]',
            "llm": {
                "enabled": True,
                "baseUrl": "http://example.test/v1",
                "apiKey": "secret",
                "model": "kimi-k2.6",
                "smartRouting": True,
            },
        }
    )

    assert answer["modelAnswer"] == "B"
    assert answer["answerMode"] == "deterministic"
    assert answer["llmStatus"] == "skipped_confident"
    assert not llm.calls


def test_smart_routing_calls_llm_for_short_answer_to_preserve_accuracy(tmp_path):
    llm = FakeLlmClient(answer="根据证据，答案是：96%。")
    service = _service_with_llm(tmp_path, llm)
    service.add_document_pages(
        filename="demo.pdf",
        source_path=tmp_path / "demo.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="demo.pdf",
                page=1,
                kind="pdf",
                title="FusionDirector",
                text="FusionDirector 智能维护的故障诊断准确率达到96%。",
            )
        ],
    )

    answer = service.answer_question(
        {
            "questionType": "short_answer",
            "question": "FusionDirector的故障诊断准确率是多少？",
            "options": "",
            "llm": {
                "enabled": True,
                "baseUrl": "http://example.test/v1",
                "apiKey": "secret",
                "model": "kimi-k2.6",
                "smartRouting": True,
            },
        }
    )

    assert answer["answerMode"] == "llm"
    assert answer["llmStatus"] == "called"
    assert answer["modelAnswer"] == "96%"
    assert llm.calls


def test_smart_routing_calls_llm_for_true_false_to_preserve_accuracy(tmp_path):
    llm = FakeLlmClient(answer="答案：❌。")
    service = _service_with_llm(tmp_path, llm)
    service.add_document_pages(
        filename="demo.pdf",
        source_path=tmp_path / "demo.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="demo.pdf",
                page=1,
                kind="pdf",
                title="FusionDirector",
                text="FusionDirector 智能维护的故障诊断准确率达到96%。",
            )
        ],
    )

    answer = service.answer_question(
        {
            "questionType": "true_false",
            "question": "FusionDirector的故障诊断准确率为90%。",
            "options": "",
            "llm": {
                "enabled": True,
                "baseUrl": "http://example.test/v1",
                "apiKey": "secret",
                "model": "kimi-k2.6",
                "smartRouting": True,
            },
        }
    )

    assert answer["answerMode"] == "llm"
    assert answer["llmStatus"] == "called"
    assert answer["modelAnswer"] == "❌"
    assert llm.calls


def test_smart_routing_calls_llm_for_uncertain_choice(tmp_path):
    llm = FakeLlmClient(answer="答案：B。")
    service = _service_with_llm(tmp_path, llm)
    service.add_document_pages(
        filename="demo.pdf",
        source_path=tmp_path / "demo.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="demo.pdf",
                page=1,
                kind="pdf",
                title="FusionDirector",
                text="FusionDirector 平台文档仅概述系统能力，未在本页展开具体模块。",
            )
        ],
    )

    answer = service.answer_question(
        {
            "questionType": "single_choice",
            "question": "FusionDirector支持哪项能力？",
            "options": '["智能维护","智能发现"]',
            "llm": {
                "enabled": True,
                "baseUrl": "http://example.test/v1",
                "apiKey": "secret",
                "model": "kimi-k2.6",
                "smartRouting": True,
            },
        }
    )

    assert answer["answerMode"] == "llm"
    assert answer["llmStatus"] == "called"
    assert answer["modelAnswer"] == "B"
    assert llm.calls


def test_fill_tasks_runs_independent_answers_concurrently_after_resolving_context(tmp_path):
    db_path = tmp_path / "app.db"
    init_db(db_path)
    service = _ConcurrentProbeWorkspace(
        connect(db_path),
        tmp_path,
        settings=Settings(
            storage_dir=str(tmp_path),
            database_path=str(db_path),
            batch_concurrency=4,
        ),
    )
    question_set = {
        "tasks": [
            {"id": 1, "questionType": "short_answer", "question": "FusionDirector的定位是什么？", "options": ""},
            {"id": 2, "questionType": "short_answer", "question": "该平台有什么能力？", "options": ""},
            {"id": 3, "questionType": "short_answer", "question": "FusionXpark GB10是什么？", "options": ""},
            {"id": 4, "questionType": "short_answer", "question": "这款设备支持什么？", "options": ""},
        ]
    }
    progress = []

    result = service.fill_tasks_with_progress(question_set, on_progress=lambda done, total, task: progress.append(done))

    assert [task["id"] for task in result["tasks"]] == [1, 2, 3, 4]
    assert "FusionDirector" in result["tasks"][1]["modelAnswer"]
    assert "FusionXpark GB10" in result["tasks"][3]["modelAnswer"]
    assert service.max_active > 1
    assert sorted(progress) == [1, 2, 3, 4]


class _ConcurrentProbeWorkspace(WorkspaceService):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.active = 0
        self.max_active = 0
        self.lock = threading.Lock()

    def answer_question(self, task):
        with self.lock:
            self.active += 1
            self.max_active = max(self.max_active, self.active)
        time.sleep(0.05)
        with self.lock:
            self.active -= 1
        return {
            "modelAnswer": task.get("_resolvedQuestion") or task.get("question"),
            "evidence": [],
            "confidence": 1,
            "status": "success",
            "latencyMs": 1,
        }


def test_answer_question_falls_back_to_deterministic_answer_when_llm_fails(tmp_path):
    llm = FakeLlmClient(error=RuntimeError("model unavailable"))
    service = _service_with_llm(tmp_path, llm)
    service.add_document_pages(
        filename="demo.pdf",
        source_path=tmp_path / "demo.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="demo.pdf",
                page=1,
                kind="pdf",
                title="FusionDirector",
                text="FusionDirector 智能维护的故障诊断准确率达到96%。",
            )
        ],
    )

    answer = service.answer_question(
        {
            "id": 21,
            "questionType": "short_answer",
            "question": "FusionDirector的故障诊断准确率是多少？",
            "options": "",
            "llm": {"enabled": True, "baseUrl": "http://example.test/v1", "apiKey": "secret", "model": "kimi-k2.6"},
        }
    )

    assert answer["modelAnswer"] == "96%"
    assert answer["answerMode"] == "deterministic_fallback"
    assert answer["llmStatus"] == "fallback"
    assert "model unavailable" in answer["llmError"]


def test_answer_question_reports_missing_llm_key_without_calling_model(tmp_path):
    llm = FakeLlmClient()
    service = _service_with_settings(
        tmp_path,
        Settings(storage_dir=str(tmp_path), database_path=str(tmp_path / "app.db"), llm_api_key=""),
        llm_client=llm,
    )
    service.add_document_pages(
        filename="demo.pdf",
        source_path=tmp_path / "demo.pdf",
        kind="pdf",
        pages=[
            PageRecord(
                doc_id="demo.pdf",
                page=1,
                kind="pdf",
                title="FusionDirector",
                text="FusionDirector 智能维护的故障诊断准确率达到96%。",
            )
        ],
    )

    answer = service.answer_question(
        {
            "questionType": "short_answer",
            "question": "FusionDirector的故障诊断准确率是多少？",
            "options": "",
            "llm": {"enabled": True, "baseUrl": "http://example.test/v1", "model": "kimi-k2.6"},
        }
    )

    assert answer["modelAnswer"] == "96%"
    assert answer["llmStatus"] == "missing_api_key"
    assert not llm.calls


def test_answer_question_reports_no_evidence_before_llm_call(tmp_path):
    llm = FakeLlmClient()
    service = _service_with_settings(
        tmp_path,
        Settings(storage_dir=str(tmp_path), database_path=str(tmp_path / "app.db"), llm_api_key="secret"),
        llm_client=llm,
    )

    answer = service.answer_question(
        {
            "questionType": "open_ended",
            "question": "不存在的文档有什么结论？",
            "options": "",
            "llm": {"enabled": True, "baseUrl": "http://example.test/v1", "model": "kimi-k2.6"},
        }
    )

    assert answer["status"] == "failed"
    assert answer["llmStatus"] == "skipped_no_evidence"
    assert not llm.calls
