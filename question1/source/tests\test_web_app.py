import json
from datetime import date
from pathlib import Path

from fastapi.testclient import TestClient

import web_app
from bid_aggregator.config import LLMConfigError
from bid_aggregator.intent_agent import IntentParseResult
from bid_aggregator.models import AgentStep, AgentTrace, QueryIntent, RunResult, SourceResult, TenderRecord
from bid_aggregator.nlp import parse_query
from bid_aggregator.storage import Storage


def test_api_run_payload_contains_download_url_and_preview(tmp_path, monkeypatch):
    report = tmp_path / "绀轰緥闂_202605171030.docx"
    report.write_bytes(b"docx-bytes")
    intent = parse_query("鏈€杩?涓湀瀹夊窘鐪佹湇鍔″櫒鎷涙爣淇℃伅閮芥湁鍝簺")
    record = TenderRecord(
        title="瀹夊窘鏈嶅姟鍣ㄩ噰璐」鐩嫑鏍囧叕鍛?",
        publish_date="2026-05-01",
        source="涓浗鎷涙爣鎶曟爣鍏叡鏈嶅姟骞冲彴",
        url="https://ctbpsp.com/#/bulletinDetail?uuid=abc",
        summary="鏈」鐩噰璐湇鍔″櫒銆?",
        deadline="2026-05-20 09:00:00",
        risk="涓闄╋細璺濇埅姝?3 澶?",
    )
    result = RunResult(
        intent=intent,
        records=[record],
        output_path=str(report),
        source_results=[
            SourceResult(
                "涓浗鎷涙爣鎶曟爣鍏叡鏈嶅姟骞冲彴",
                [record],
                authenticated=False,
                authority_tier="鍥藉瀹樻柟",
                coverage="鍏ㄥ浗",
                matched_region="瀹夊窘",
                smoke_status="verified",
            )
        ],
        elapsed_seconds=1.23,
        agent_trace=AgentTrace(
            enabled=True,
            model="xfusion/DeepSeek-V4-Flash",
            summary="闇€浼樺厛鍏虫敞鎶曟爣鎴鏃堕棿銆?",
            steps=[AgentStep("鍏憡瀹￠槄", "瀹屾垚", "妯″瀷杩斿洖缁撴瀯鍖栧闃呯粨鏋溿€?")],
        ),
    )
    monkeypatch.setattr(web_app, "run_query", lambda query: result)

    response = TestClient(web_app.app).post("/api/run", data={"query": intent.raw_query})

    assert response.status_code == 200
    payload = response.json()
    assert payload["records"] == 1
    assert payload["file_size"] == len(b"docx-bytes")
    assert payload["download_url"].startswith("/download/") and payload["download_url"].endswith(".docx")
    assert payload["preview"][0]["title"] == "瀹夊窘鏈嶅姟鍣ㄩ噰璐」鐩嫑鏍囧叕鍛?"
    assert payload["sources"][0]["status"] == "success"
    assert payload["sources"][0]["auth_note"] == "鍥藉瀹樻柟"
    assert payload["sources"][0]["authority_tier"] == "鍥藉瀹樻柟"
    assert payload["sources"][0]["coverage"] == "鍏ㄥ浗"
    assert payload["sources"][0]["matched_region"] == "瀹夊窘"
    assert payload["sources"][0]["smoke_status"] == "verified"
    assert payload["agent"]["enabled"] is True
    assert [item["id"] for item in payload["pipeline"]] == ["intent", "collect", "clean", "review", "report"]
    assert payload["pipeline"][0]["status"] == "done"
    assert payload["pipeline"][1]["metric"]
    assert payload["pipeline"][4]["status"] == "done"
    assert payload["agent"]["steps"][0]["name"] == "鍏憡瀹￠槄"


def test_api_run_pipeline_uses_real_agent_trace_steps(tmp_path, monkeypatch):
    report = tmp_path / "report.docx"
    report.write_bytes(b"docx-bytes")
    intent = parse_query("最近1个月安徽省服务器招标信息都有哪些")
    result = RunResult(
        intent=intent,
        records=[],
        output_path=str(report),
        source_results=[],
        elapsed_seconds=0.3,
        agent_trace=AgentTrace(
            enabled=True,
            model="deepseek-v4-pro",
            steps=[
                AgentStep("意图解析 Agent", "完成", "模型复核四要素可执行。"),
                AgentStep("多源检索 Agent", "完成", "模型复核来源覆盖。"),
                AgentStep("字段抽取 Agent", "完成", "模型抽取字段。"),
                AgentStep("质量复核 Agent", "完成", "模型复核质量。"),
                AgentStep("Word 成稿 Agent", "完成", "模型生成报告重点。"),
            ],
        ),
    )
    monkeypatch.setattr(web_app, "run_query", lambda query: result)

    response = TestClient(web_app.app).post("/api/run", data={"query": intent.raw_query})

    assert response.status_code == 200
    payload = response.json()
    assert payload["pipeline"][0]["detail"] == "模型复核四要素可执行。"
    assert payload["pipeline"][2]["name"] == "字段抽取 Agent"
    assert payload["pipeline"][2]["detail"] == "模型抽取字段。"
    assert payload["pipeline"][3]["name"] == "质量复核 Agent"
    assert payload["pipeline"][4]["detail"] == "模型生成报告重点。"


def test_api_run_payload_creates_raw_text_corpus(tmp_path, monkeypatch):
    report = tmp_path / "report.docx"
    report.write_bytes(b"docx-bytes")
    intent = parse_query("鏈€杩?涓湀瀹夊窘鐪佹湇鍔″櫒鎷涙爣淇℃伅閮芥湁鍝簺")
    record = TenderRecord(
        title="瀹夊窘鏈嶅姟鍣ㄩ噰璐」鐩嫑鏍囧叕鍛?",
        publish_date="2026-05-01",
        source="涓浗鎷涙爣鎶曟爣鍏叡鏈嶅姟骞冲彴",
        url="https://example.com/tender",
        summary="鏈」鐩噰璐湇鍔″櫒锛岃姹備緵搴斿晢鎸夋湡鎻愪氦鎶曟爣鏂囦欢銆?",
        deadline="2026-05-20 09:00:00",
        risk="涓闄╋細璺濇埅姝?3 澶?",
    )
    result = RunResult(
        intent=intent,
        records=[record],
        output_path=str(report),
        source_results=[SourceResult("涓浗鎷涙爣鎶曟爣鍏叡鏈嶅姟骞冲彴", [record], authenticated=False)],
        elapsed_seconds=0.8,
    )
    monkeypatch.setattr(web_app, "run_query", lambda query: result)

    response = TestClient(web_app.app).post("/api/run", data={"query": intent.raw_query})

    assert response.status_code == 200
    payload = response.json()
    assert payload["raw_text_files"] == 1
    assert payload["raw_text_dir"].endswith("_raw_txt")
    raw_dir = Path(payload["raw_text_dir"])
    assert raw_dir.exists()
    raw_text = next(raw_dir.glob("*.txt")).read_text(encoding="utf-8")
    assert "瀹夊窘鏈嶅姟鍣ㄩ噰璐」鐩嫑鏍囧叕鍛?" in raw_text
    assert "鏈」鐩噰璐湇鍔″櫒" in raw_text


def test_api_ask_answers_from_raw_text_corpus(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    raw_dir = tmp_path / "outputs" / "demo_raw_txt"
    raw_dir.mkdir(parents=True)
    (raw_dir / "001_demo_tender.txt").write_text(
        "\n".join(
            [
                "标题：安徽服务器采购项目招标公告",
                "来源：中国招标投标公共服务平台",
                "链接：https://example.com/tender",
                "摘要：采购服务器，截止时间为 2026-05-20，需优先确认投标文件。",
                "风险：中风险：距截止 3 天",
            ]
        ),
        encoding="utf-8",
    )

    response = TestClient(web_app.app).post(
        "/api/ask",
        data={"raw_text_dir": str(raw_dir), "question": "我应该优先关注什么？"},
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["llm_status"] == "disabled"
    assert payload["answer"]
    assert payload["citations"][0]["title"]
    assert payload["citations"][0]["url"] == "https://example.com/tender"


def test_api_run_marks_login_source_as_cookie_needed(tmp_path, monkeypatch):
    report = tmp_path / "鐧诲綍鎬佺ず渚媉202605171030.docx"
    report.write_bytes(b"docx-bytes")
    intent = parse_query("鏈€杩?涓湀杞欢鎷涙爣淇℃伅閮芥湁鍝簺")
    result = RunResult(
        intent=intent,
        records=[],
        output_path=str(report),
        source_results=[
            SourceResult(
                "鍓戦奔鏍囪锛堢櫥褰曟€侊級",
                [],
                error="鐧诲綍 Cookie 鏈厤缃?",
                authenticated=False,
                requires_login=True,
            )
        ],
        elapsed_seconds=0.5,
    )
    monkeypatch.setattr(web_app, "run_query", lambda query: result)

    response = TestClient(web_app.app).post("/api/run", data={"query": intent.raw_query})

    assert response.status_code == 200
    payload = response.json()
    assert payload["sources"][0]["status"] == "login-needed"
    assert payload["pipeline"][3]["status"] == "warning"
    assert payload["sources"][0]["status_label"]
    assert payload["sources"][0]["auth_note"]


def test_download_route_serves_only_outputs_docx(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    outputs = tmp_path / "outputs"
    outputs.mkdir()
    (outputs / "report.docx").write_bytes(b"docx-bytes")
    (tmp_path / "secret.docx").write_bytes(b"secret")
    client = TestClient(web_app.app)

    ok = client.get("/download/report.docx")
    blocked = client.get("/download/..%2Fsecret.docx")

    assert ok.status_code == 200
    assert ok.content == b"docx-bytes"
    assert "report.docx" in ok.headers["content-disposition"]
    assert blocked.status_code in {400, 404}


def test_page_uses_progressive_agent_run_console():
    response = TestClient(web_app.app).get("/")

    assert response.status_code == 200
    html = response.text
    assert 'id="agentRunConsole"' in html
    assert "startAgentRun" in html
    assert "completeAgentRun" in html
    assert "agentStages" in html
    assert "minMs: 5000" in html
    assert "messages:" in html
    assert "stageStartedAt" in html
    assert "agent-thinking" in html
    assert "agent-thinking-check" in html
    assert "agent-task-progress" in html
    assert "taskProgressPercent" in html
    assert "messageStatusClass" in html
    assert "just-done" in html
    assert "toFixed(1)" in html
    assert "coarseOverallProgress" in html
    assert "showResult" in html
    assert "panel-reveal" in html
    assert "requestAnimationFrame" in html
    assert "cancelAnimationFrame" in html
    assert "max-height:146px" not in html
    assert "overflow:visible" in html
    assert "fastForwardAgentRun" in html
    assert "summarizing ? '总结中'" in html
    assert "绛夊緟鍚庣缁撴灉鍥炲～" not in html
    assert "agent-current-action" not in html
    assert "agent-detail-toggle" not in html
    assert "renderStageDetail" not in html
    assert "fallbackCount" in html
    assert "search_strategy" in html
    assert "API Key" in html
    assert "AI 意图解析 Agent" in html
    assert "已使用规则解析" in html
    assert "回退原因" in html
    assert "search_strategy" in html
    assert "coarseOverallProgress" in html
    assert "taskProgressPercent" in html
    assert "messageStatusClass" in html
    assert "data-agent-run" in html
    assert "Agent Run Console" in html
    assert "waitingForPayload" in html
    assert html.count('<article class="mission-node waiting"') == 0
    assert "renderMission(payload.pipeline" not in html


def test_page_keeps_actions_before_agent_console_and_requires_parse_first():
    response = TestClient(web_app.app).get("/")

    assert response.status_code == 200
    html = response.text
    assert 'class="actions action-strip"' in html
    assert html.index('class="process-rail"') < html.index('class="examples"')
    assert html.index('class="examples"') < html.index('class="actions action-strip"')
    assert html.index('class="process-rail"') < html.index('id="agentRunConsole"')
    assert '<button id="runBtn" type="button" disabled' in html
    assert "let parsedQueryKey = ''" in html
    assert "function canGenerateWord()" in html
    assert "markIntentDirty()" in html
    assert 'id="runBtn" type="button" disabled title=' in html
    assert "postForm('/api/run')" in html
    assert "data-task-cancel" in html


def test_page_contains_hash_routed_views_and_storage_state():
    response = TestClient(web_app.app).get("/")

    assert response.status_code == 200
    html = response.text
    for view in ("home", "confirm", "agent", "report", "corpus", "archive", "doctor"):
        assert f'data-view="{view}"' in html
    assert "function currentRoute()" in html
    assert "function navigateTo(route)" in html
    assert "function renderRoute()" in html
    assert "window.addEventListener('hashchange', renderRoute)" in html
    assert "bidUi.v1.query" in html
    assert "bidUi.v1.intentPayload" in html
    assert "bidUi.v1.runPayload" in html
    assert "bidUi.v1.activeRawTextDir" in html
    assert "sessionStorage.setItem" in html
    assert "sessionStorage.getItem" in html


def test_top_workflow_nav_is_removed():
    html = TestClient(web_app.app).get("/").text

    assert 'class="app-nav"' not in html
    assert "工作流导航" not in html
    assert ".app-nav" not in html
    assert "navLinks" not in html


def test_page_generation_flow_confirms_before_agent_run():
    response = TestClient(web_app.app).get("/")

    assert response.status_code == 200
    html = response.text
    assert 'id="confirmView"' in html
    assert 'id="startWordBtn"' in html
    assert 'id="viewReportBtn"' in html
    assert "renderConfirmView" in html
    assert "startConfirmedRun" in html
    assert "navigateTo('confirm')" in html
    assert "navigateTo('agent')" in html
    assert "navigateTo('report')" in html
    run_call = html.index("postForm('/api/run')")
    confirm_flow = html.index("function startConfirmedRun")
    assert confirm_flow < run_call


def test_agent_report_button_requires_final_agent_completion():
    html = TestClient(web_app.app).get("/").text

    assert 'id="viewReportBtn" type="button" disabled data-report-ready="false"' in html
    assert "function canViewReport()" in html
    assert "function setReportReady(value)" in html
    assert "viewReportBtn.addEventListener('click', () => navigateTo('report'))" not in html
    assert "if (!canViewReport())" in html
    assert "Word 成稿 Agent 跑到 100% 后才能查看报告。" in html

    start_flow = html[html.index("async function startConfirmedRun") : html.index("scheduleBtn.addEventListener")]
    assert start_flow.index("setReportReady(false, { show: true })") < start_flow.index("postForm('/api/run')")
    assert start_flow.index("await completeAgentRun(payload)") < start_flow.index("setReportReady(true)")
    assert start_flow.index("await completeAgentRun(payload)") < start_flow.index("storeJson(STORAGE_KEYS.run, payload)")

    agent_route = html[html.index("function renderAgentRoute") : html.index("function renderReportView")]
    assert "if (savedRun && reportReady)" in agent_route
    assert "setReportReady(false, { show: true })" in agent_route


def test_non_home_routes_include_home_and_back_navigation():
    html = TestClient(web_app.app).get("/").text

    route_names = ("confirm", "agent", "report", "corpus", "archive", "config", "doctor")
    for index, route in enumerate(route_names):
        start = html.index(f'data-view="{route}"')
        if index + 1 < len(route_names):
            end = html.index(f'data-view="{route_names[index + 1]}"')
        else:
            end = html.index("</main>")
        route_markup = html[start:end]
        assert 'data-route-home' in route_markup
        assert 'data-route-back' in route_markup
        assert "返回首页" in route_markup
        assert "返回上一页" in route_markup

    assert "function goBackRoute()" in html
    assert "event.target.closest('[data-route-back]')" in html


def test_page_report_corpus_archive_and_doctor_are_separate_views():
    response = TestClient(web_app.app).get("/")

    assert response.status_code == 200
    html = response.text
    assert 'id="reportView"' in html
    assert 'id="corpusView"' in html
    assert 'id="archiveView"' in html
    assert 'id="doctorView"' in html
    assert 'id="doctorResult"' in html
    assert "renderReportView" in html
    assert "renderCorpusView" in html
    assert "renderArchiveView" in html
    assert "renderDoctorView" in html
    assert "deriveRawTextDirFromDownload" in html
    assert "data-history-corpus" in html
    assert "fetch('/api/ask'" in html
    assert "renderCorpusAnswer" in html
    assert "renderHealth(payload)" in html
    assert "data-task-cancel" in html


def test_health_check_uses_dedicated_doctor_view_not_archive():
    html = TestClient(web_app.app).get("/").text

    archive_markup = html[html.index('id="archiveView"') : html.index('id="doctorView"')]
    doctor_markup = html[html.index('id="doctorView"') : html.index("</main>")]

    assert "SOURCE DOCTOR" not in archive_markup
    assert "真实来源体检" not in archive_markup
    assert "SOURCE DOCTOR" in doctor_markup
    assert "真实来源体检" in doctor_markup
    assert "navigateTo('doctor')" in html
    assert "navigateTo('archive')" in html


def test_page_removes_bidcenter_cookie_from_frontend_and_colors_examples():
    response = TestClient(web_app.app).get("/")

    assert response.status_code == 200
    html = response.text
    assert "鐧诲綍鎬?Cookie" not in html
    assert 'id="cookiePanel"' not in html
    assert "淇濆瓨鐧诲綍鎬?Cookie" not in html
    assert 'id="cookieSource"' not in html
    assert "bidcenter" not in html
    assert ".examples button:nth-child(1)" in html
    assert ".examples button:nth-child(2)" in html
    assert ".examples button:nth-child(3)" in html


def test_api_schedule_cancel_removes_registered_task(tmp_path, monkeypatch):
    db_path = tmp_path / "state.db"
    storage = Storage(db_path)
    task_id = storage.save_task(parse_query("鏈€杩?涓湀涓婃捣鍏呯數妗╂嫑鏍囦俊鎭兘鏈夊摢浜涳紝璇锋眹鎬诲悗姣忓ぉ9:00鍙戦€佺粰鎴?"))
    monkeypatch.setattr(web_app, "load_config", lambda: {"database": str(db_path)})

    response = TestClient(web_app.app).post("/api/schedule/cancel", data={"task_id": task_id})

    assert response.status_code == 200
    payload = response.json()
    assert payload["task_id"] == task_id
    assert payload["removed"] is True
    assert storage.list_tasks() == []


def test_page_renders_history_files_in_scroll_window():
    files = [
        {"name": f"report-{index}.docx", "size": f"{index}.0 KB", "download_url": f"/download/report-{index}.docx"}
        for index in range(1, 6)
    ]

    html = web_app._page(files, [])

    assert 'class="history-list history-scroll-window"' in html
    assert 'class="history-more"' not in html
    assert "report-1.docx" in html
    assert "report-2.docx" in html
    assert "report-3.docx" in html
    assert "report-4.docx" in html
    assert "report-5.docx" in html


def test_page_contains_long_text_folding_for_agent_sources_and_tables():
    response = TestClient(web_app.app).get("/")

    assert response.status_code == 200
    html = response.text
    assert "function compactText(value, limit = 80)" in html
    assert "function renderExpandableText(label, value, limit = 96)" in html
    assert "agent.summary" in html
    assert "step.detail" in html
    assert "s.error" in html
    assert "s.search_strategy" in html
    assert "compactText(r.title, 58)" in html
    assert 'class="table-scroll"' in html


def test_page_contains_raw_text_ask_agent_ui():
    response = TestClient(web_app.app).get("/")

    assert response.status_code == 200
    html = response.text
    assert "renderCorpusPanel(payload)" in html
    assert "data-corpus-question" in html
    assert "data-ask-corpus" in html
    assert "data-corpus-question" in html
    assert "renderCorpusAnswer" in html
    assert "fetch('/api/ask'" in html


def test_page_renders_all_result_source_cards_including_failures():
    response = TestClient(web_app.app).get("/")

    assert response.status_code == 200
    assert "filter((s) => s.status === 'success')" not in response.text
    assert "payload.sources || []" in response.text
    assert "失败原因" in response.text


def test_api_health_returns_doctor_payload(monkeypatch):
    expected = {
        "status": "warning",
        "dependencies": [],
        "llm": {"model": "kimi-k2.6"},
        "cookies": {},
        "sources": [],
        "recommendations": ["璁剧疆 HACKATHON_API_KEY"],
    }
    monkeypatch.setattr(web_app, "run_doctor", lambda smoke=False: expected)

    response = TestClient(web_app.app).get("/api/health")

    assert response.status_code == 200
    assert response.json() == expected


def test_api_environment_config_status_is_sanitized(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    (tmp_path / "config.local.json").write_text(
        json.dumps(
            {
                "llm": {
                    "enabled": True,
                    "base_url": "http://example.test/v1",
                    "model": "fast-model",
                    "api_key": "secret-api-key",
                },
                "login_cookies": {"jianyu360": "SESSION=abc; token=def"},
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )

    response = TestClient(web_app.app).get("/api/config/environment")

    assert response.status_code == 200
    payload = response.json()
    serialized = json.dumps(payload, ensure_ascii=False)
    assert payload["llm"]["base_url"] == "http://example.test/v1"
    assert payload["llm"]["model"] == "fast-model"
    assert payload["llm"]["api_key_configured"] is True
    assert payload["cookies"]["jianyu360"]["configured"] is True
    assert "secret-api-key" not in serialized
    assert "SESSION=abc" not in serialized


def test_api_save_environment_config_replaces_old_local_values(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    (tmp_path / "config.local.json").write_text(
        json.dumps(
            {
                "database": "data/state.db",
                "llm": {
                    "enabled": True,
                    "base_url": "http://old.example/v1",
                    "model": "old-model",
                    "api_key": "old-key",
                    "api_key_file": "old-key.txt",
                },
                "login_cookies": {"jianyu360": "OLDSESSION=1"},
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )

    response = TestClient(web_app.app).post(
        "/api/config/environment",
        data={
            "base_url": "http://new.example/v1/",
            "model": "new-model",
            "api_key": "new-key",
            "cookie": "Cookie: NEWSESSION=2; token=3",
        },
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["llm"]["base_url"] == "http://new.example/v1"
    assert payload["llm"]["model"] == "new-model"
    assert payload["llm"]["api_key_configured"] is True
    assert payload["cookies"]["jianyu360"]["configured"] is True

    for config_name in ("config.local.json", "config.json"):
        saved = json.loads((tmp_path / config_name).read_text(encoding="utf-8"))
        serialized = json.dumps(saved, ensure_ascii=False)
        if config_name == "config.local.json":
            assert saved["database"] == "data/state.db"
        assert saved["llm"]["enabled"] is True
        assert saved["llm"]["base_url"] == "http://new.example/v1"
        assert saved["llm"]["model"] == "new-model"
        assert saved["llm"]["api_key"] == "new-key"
        assert saved["llm"]["api_key_file"] == ""
        assert saved["login_cookies"]["jianyu360"] == "NEWSESSION=2; token=3"
        assert "old-key" not in serialized
        assert "OLDSESSION=1" not in serialized


def test_page_contains_environment_config_view_and_actions():
    html = TestClient(web_app.app).get("/").text

    assert 'data-view="config"' in html
    assert 'id="environmentConfigBtn"' in html
    assert 'id="environmentConfigForm"' in html
    assert "配置环境" in html
    assert "function renderConfigView()" in html
    assert "fetch('/api/config/environment'" in html
    assert "navigateTo('config')" in html


def test_api_save_jianyu_cookie_writes_local_config(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    (tmp_path / "config.local.json").write_text(
        json.dumps({"llm": {"enabled": True, "api_key": "keep-me"}}, ensure_ascii=False),
        encoding="utf-8",
    )

    response = TestClient(web_app.app).post(
        "/api/cookies/jianyu",
        data={"cookie": "Cookie: SESSION=abc; token=def"},
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["configured"] is True
    assert "SESSION=abc" not in json.dumps(payload, ensure_ascii=False)
    saved = json.loads((tmp_path / "config.local.json").read_text(encoding="utf-8"))
    assert saved["llm"]["api_key"] == "keep-me"
    assert saved["login_cookies"]["jianyu360"] == "SESSION=abc; token=def"


def test_api_save_bidcenter_cookie_writes_local_config(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)

    response = TestClient(web_app.app).post(
        "/api/cookies/bidcenter",
        data={"cookie": "Cookie: BIDSESSION=abc; token=def"},
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["configured"] is True
    saved = json.loads((tmp_path / "config.local.json").read_text(encoding="utf-8"))
    assert saved["login_cookies"]["bidcenter"] == "BIDSESSION=abc; token=def"


def test_api_save_jianyu_cookie_allows_remote_header(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)

    response = TestClient(web_app.app).post(
        "/api/cookies/jianyu",
        data={"cookie": "SESSION=abc"},
        headers={"cf-connecting-ip": "203.0.113.1"},
    )

    assert response.status_code == 200
    assert (tmp_path / "config.local.json").exists()


def test_api_run_returns_explicit_error_when_llm_enabled_but_key_missing(monkeypatch):
    monkeypatch.setattr(
        web_app,
        "run_query",
        lambda query: (_ for _ in ()).throw(LLMConfigError("LLM enabled but API key is missing")),
    )

    response = TestClient(web_app.app).post("/api/run", data={"query": "server bidding in henan"})

    assert response.status_code == 400
    assert "API key is missing" in response.text


def test_api_run_marks_ccgp_limited_error_as_warning(tmp_path, monkeypatch):
    report = tmp_path / 'limited.docx'
    report.write_bytes(b'docx-bytes')
    intent = parse_query('server bidding in henan')
    result = RunResult(
        intent=intent,
        records=[],
        output_path=str(report),
        source_results=[
            SourceResult(
                '中国政府采购网',
                [],
                error='RuntimeError: 中国政府采购网触发反爬限制（频繁访问）',
                authenticated=False,
                requires_login=False,
                search_strategy='fallback(national+regional-keyword)',
            )
        ],
        elapsed_seconds=0.5,
    )
    monkeypatch.setattr(web_app, 'run_query', lambda query: result)

    response = TestClient(web_app.app).post('/api/run', data={'query': intent.raw_query})

    assert response.status_code == 200
    payload = response.json()
    assert payload['sources'][0]['status'] == 'warning'
    assert payload['sources'][0]['status_label']
    assert payload['sources'][0]['search_strategy'] == 'fallback(national+regional-keyword)'


def test_api_parse_returns_intent_agent_metadata(monkeypatch):
    intent = QueryIntent(
        raw_query="最近1个月汝南县服务器招标信息都有哪些",
        keyword="服务器",
        region="汝南县",
        province="河南",
        city="驻马店",
        district="汝南县",
        start_date=date(2026, 4, 19),
        end_date=date(2026, 5, 19),
    )
    parsed = IntentParseResult(
        intent=intent,
        parse_source="llm",
        model="kimi-k2.6",
        confidence=0.94,
        steps=[AgentStep("Extractor", "完成", "识别关键词和检索范围")],
        fallback_reason=None,
        elapsed_seconds=7.3,
        warnings=[],
    )
    monkeypatch.setattr(web_app, "load_config", lambda: {"llm": {"enabled": True, "api_key": "test"}})
    monkeypatch.setattr(web_app, "parse_intent_with_agent", lambda query, config: parsed)

    response = TestClient(web_app.app).post("/api/parse", data={"query": intent.raw_query})

    assert response.status_code == 200
    payload = response.json()
    assert payload["keyword"] == "服务器"
    assert payload["region"] == "汝南县"
    assert payload["province"] == "河南"
    assert payload["city"] == "驻马店"
    assert payload["district"] == "汝南县"
    assert payload["parse_source"] == "llm"
    assert payload["model"] == "kimi-k2.6"
    assert payload["confidence"] == 0.94
    assert payload["elapsed_seconds"] == 7.3
    assert payload["steps"][0]["name"] == "Extractor"


def test_api_run_reuses_cached_ai_parse_intent(tmp_path, monkeypatch):
    report = tmp_path / "r.docx"
    report.write_bytes(b"docx-bytes")
    query = "最近1个月汝南县服务器招标信息都有哪些"
    cached_intent = QueryIntent(
        raw_query=query,
        keyword="服务器",
        region="汝南县",
        province="河南",
        city="驻马店",
        district="汝南县",
        start_date=date(2026, 4, 19),
        end_date=date(2026, 5, 19),
    )
    parsed = IntentParseResult(
        intent=cached_intent,
        parse_source="llm",
        model="kimi-k2.6",
        confidence=0.94,
        steps=[],
        fallback_reason=None,
        elapsed_seconds=7.3,
        warnings=[],
    )
    captured = {}

    def fake_run_query(raw_query, **kwargs):
        captured["query"] = raw_query
        captured["intent"] = kwargs.get("intent")
        return RunResult(
            intent=kwargs["intent"],
            records=[],
            output_path=str(report),
            source_results=[],
            elapsed_seconds=0.4,
        )

    monkeypatch.setattr(web_app, "load_config", lambda: {"llm": {"enabled": True, "api_key": "test"}})
    monkeypatch.setattr(web_app, "parse_intent_with_agent", lambda raw_query, config: parsed)
    monkeypatch.setattr(web_app, "run_query", fake_run_query)

    client = TestClient(web_app.app)
    assert client.post("/api/parse", data={"query": query}).status_code == 200
    response = client.post("/api/run", data={"query": query})

    assert response.status_code == 200
    assert captured["query"] == query
    assert captured["intent"].keyword == "服务器"
    assert captured["intent"].region == "汝南县"
