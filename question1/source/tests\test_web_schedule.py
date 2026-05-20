from datetime import datetime
from zoneinfo import ZoneInfo

from fastapi.testclient import TestClient
import pytest

import bid_aggregator.nlp as nlp
import web_app
from bid_aggregator.nlp import parse_query
from bid_aggregator.storage import Storage


@pytest.fixture(autouse=True)
def disable_live_llm_for_web_schedule_tests(monkeypatch):
    web_app._PARSE_CACHE.clear()
    monkeypatch.setattr(web_app, "load_config", lambda: {"llm": {"enabled": False, "api_key": ""}})


def test_api_schedule_rejects_unscheduled_query_without_registering(monkeypatch):
    called = False

    def fake_register_schedule(query):
        nonlocal called
        called = True
        return "should-not-register"

    monkeypatch.setattr(web_app, "register_schedule", fake_register_schedule)

    response = TestClient(web_app.app).post(
        "/api/schedule",
        data={"query": "最近7天广东交换机招标信息都有哪些"},
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "该问题没有定时频率或未来发送时间，请点击立即运行。"
    assert called is False


def test_api_parse_returns_schedule_fields_for_chinese_daily_time():
    response = TestClient(web_app.app).post(
        "/api/parse",
        data={"query": "每天早上九点发送最近1个月安徽服务器招标信息"},
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["is_scheduled"] is True
    assert payload["frequency"] == "daily"
    assert payload["send_time"] == "09:00"
    assert payload["weekday"] is None
    assert payload["month_day"] is None
    assert payload["interval_minutes"] is None
    assert payload["run_date"] is None
    assert payload["schedule_label"] == "每日 09:00"


def test_api_parse_relative_delay_returns_schedulable_once_task(monkeypatch):
    monkeypatch.setattr(nlp, "_current_datetime", lambda: datetime(2026, 5, 18, 23, 40, 20))
    monkeypatch.setattr(
        web_app,
        "_current_local_datetime",
        lambda: datetime(2026, 5, 18, 23, 40, 20, tzinfo=ZoneInfo("Asia/Shanghai")),
    )

    response = TestClient(web_app.app).post(
        "/api/parse",
        data={"query": "现在请你搜索一下河南服务器招标信息，然后在1小时以后给我做一个定时任务回复"},
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["keyword"] == "服务器"
    assert payload["region"] == "河南"
    assert payload["is_scheduled"] is True
    assert payload["frequency"] == "once"
    assert payload["send_time"] == "00:41"
    assert payload["run_date"] == "2026-05-19 00:41"
    assert payload["schedule_label"] == "单次 2026-05-19 00:41"


def test_api_schedule_minutely_returns_task_and_schedule_details(monkeypatch):
    monkeypatch.setattr(web_app, "register_schedule", lambda query: "task-minutely")
    monkeypatch.setattr(web_app, "upsert_task_job", lambda task_id, config_path="config.json": True)
    monkeypatch.setattr(
        web_app,
        "_scheduler_next_run_time",
        lambda task_id: "2026-05-18 17:01",
        raising=False,
    )

    response = TestClient(web_app.app).post(
        "/api/schedule",
        data={"query": "最近7天广东交换机招标信息，每1分钟发送给我"},
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["task_id"] == "task-minutely"
    assert payload["is_scheduled"] is True
    assert payload["frequency"] == "minutely"
    assert payload["interval_minutes"] == 1
    assert payload["schedule_label"] == "每1分钟"
    assert payload["scheduler_bound"] is True
    assert payload["next_run_time"] == "2026-05-18 17:01"
    assert "定时任务已创建" in payload["message"]
    assert "将按增量生成 Word" in payload["message"]
    assert "登记" not in payload["message"]


def test_api_schedule_maps_backend_unscheduled_error_to_400(monkeypatch):
    def fake_register_schedule(query):
        raise ValueError("没有定时语义")

    monkeypatch.setattr(web_app, "register_schedule", fake_register_schedule)

    response = TestClient(web_app.app, raise_server_exceptions=False).post(
        "/api/schedule",
        data={"query": "每天9:00发送最近1个月安徽服务器招标信息"},
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "该问题没有定时频率或未来发送时间，请点击立即运行。"


def test_api_tasks_expands_schedule_display_fields(tmp_path, monkeypatch):
    db_path = tmp_path / "state.db"
    storage = Storage(db_path)
    intent = parse_query("最近7天广东交换机招标信息，每1分钟发送给我")
    task_id = storage.save_task(intent)
    monkeypatch.setattr(web_app, "load_config", lambda: {"database": str(db_path)})
    monkeypatch.setattr(web_app, "_scheduler_next_run_time", lambda value: "2026-05-18 17:01", raising=False)

    response = TestClient(web_app.app).get("/api/tasks")

    assert response.status_code == 200
    task = response.json()["tasks"][0]
    assert task["task_id"] == task_id
    assert task["query"] == "最近7天广东交换机招标信息，每1分钟发送给我"
    assert task["frequency"] == "minutely"
    assert task["send_time"] is None
    assert task["interval_minutes"] == 1
    assert task["schedule_label"] == "每1分钟"
    assert task["next_run_time"] == "2026-05-18 17:01"
    assert "last_run_at" in task
    assert "last_status" in task
    assert "last_output_path" in task
    assert "last_new_count" in task


def test_api_tasks_marks_completed_run_for_sidebar(tmp_path, monkeypatch):
    db_path = tmp_path / "state.db"
    storage = Storage(db_path)
    intent = parse_query("最近7天广东交换机招标信息，每1分钟发送给我")
    task_id = storage.save_task(intent)
    storage.record_task_run(
        task_id,
        status="success",
        output_path=str(tmp_path / "report.docx"),
        new_count=3,
        next_run_time="2026-05-18T17:02:00+08:00",
    )
    monkeypatch.setattr(web_app, "load_config", lambda: {"database": str(db_path)})
    monkeypatch.setattr(web_app, "_scheduler_next_run_time", lambda value: None, raising=False)

    response = TestClient(web_app.app).get("/api/tasks")

    assert response.status_code == 200
    task = response.json()["tasks"][0]
    assert task["last_status"] == "success"
    assert task["last_new_count"] == 3
    assert task["last_output_path"].endswith("report.docx")
    assert task["status_label"] == "已完成"
    assert task["completion_text"].endswith("定时任务已完成")
    assert "T" not in task["completion_text"]
    assert task["next_run_time"] == "2026-05-18 17:02"


def test_api_tasks_hides_unscheduled_legacy_rows(tmp_path, monkeypatch):
    db_path = tmp_path / "state.db"
    storage = Storage(db_path)
    scheduled = parse_query("最近7天广东交换机招标信息，每1分钟发送给我")
    unscheduled = parse_query("最近1个月安徽省服务器招标信息都有哪些")
    scheduled_id = storage.save_task(scheduled)
    storage.save_task(unscheduled)
    monkeypatch.setattr(web_app, "load_config", lambda: {"database": str(db_path)})
    monkeypatch.setattr(web_app, "_scheduler_next_run_time", lambda value: None, raising=False)

    response = TestClient(web_app.app).get("/api/tasks")

    assert response.status_code == 200
    tasks = response.json()["tasks"]
    assert [task["task_id"] for task in tasks] == [scheduled_id]
    assert tasks[0]["schedule_label"] == "每1分钟"


def test_page_sidebar_renders_completed_schedule_task():
    task = {
        "task_id": "task-1",
        "query": "最近7天广东交换机招标信息，每1分钟发送给我",
        "schedule_label": "每1分钟",
        "next_run_time": "2026-05-18 17:02",
        "last_run_at": "2026-05-18T17:01:20+08:00",
        "last_status": "success",
        "last_output_path": "outputs/report.docx",
        "last_new_count": 3,
        "status_label": "已完成",
        "completion_text": "2026-05-18 17:01 定时任务已完成",
    }

    html = web_app._task_item(task)

    assert "2026-05-18 17:01 定时任务已完成" in html
    assert "新增：3 条" in html
    assert "输出：outputs/report.docx" in html


def test_page_has_schedule_preview_and_receipt_ui():
    html = TestClient(web_app.app).get("/").text

    assert "调度预览" in html
    assert "任务回执" in html
    assert "任务目标" in html
    assert "触发器" in html
    assert "下一次运行" in html
    assert "schedule-facts" in html
    assert "schedule-preview-actions" in html
    assert "data-create-schedule" in html
    assert "const openAttr = scheduled ? ' open' : '';" in html
    assert "task-meta-grid" in html


def test_archive_schedule_section_uses_real_overview_not_placeholder():
    html = TestClient(web_app.app).get("/").text

    assert 'id="scheduleOverview"' in html
    assert "任务总览" in html
    assert "已创建" in html
    assert "待运行" in html
    assert "解析后创建" not in html
    assert "分钟/每日/单次" not in html
    assert "完成时间 / 新增数量 / Word 输出" not in html


def test_page_schedule_button_parses_before_schedule():
    html = TestClient(web_app.app).get("/").text
    handler_start = html.index("scheduleBtn.addEventListener('click'")
    handler_end = html.index("if (scheduleList)", handler_start)
    handler = html[handler_start:handler_end]

    assert "postForm('/api/parse')" in handler
    assert "postForm('/api/schedule')" in handler
    assert handler.index("postForm('/api/parse')") < handler.index("postForm('/api/schedule')")
    assert "is_scheduled" in handler
    assert "renderScheduleSuccess" in html
    assert "function createScheduleFromCurrentQuery()" in html
    assert "event.target.closest('[data-create-schedule]')" in html
    assert "navigateTo('archive')" in handler
    assert 'id="scheduleBtn"' in html
    assert 'data-view="archive"' in html
    assert "登记定时" not in html


def test_page_health_button_requests_source_smoke():
    html = TestClient(web_app.app).get("/").text
    handler_start = html.index("healthBtn.addEventListener('click'")
    handler_end = html.index("result.addEventListener", handler_start)
    handler = html[handler_start:handler_end]

    assert "/api/health?source_smoke=true" in handler


def test_page_health_cards_humanize_backend_source_errors():
    html = TestClient(web_app.app).get("/").text

    assert "function sourceHealthMessage" in html
    assert "sourceHealthMessage(s)" in html
    assert "escapeHtml(s.message || '')" not in html
