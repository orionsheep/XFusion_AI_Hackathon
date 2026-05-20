from __future__ import annotations

from datetime import date, datetime
from types import SimpleNamespace
from zoneinfo import ZoneInfo

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.date import DateTrigger
from apscheduler.triggers.interval import IntervalTrigger
import pytest

from bid_aggregator import scheduler, service
from bid_aggregator.service import ScheduleValidationError
from bid_aggregator.storage import Storage


TZ = ZoneInfo("Asia/Shanghai")


def _intent(**overrides):
    values = {
        "raw_query": "recent server bids",
        "keyword": "server",
        "region": None,
        "province": None,
        "city": None,
        "district": None,
        "start_date": date(2026, 5, 1),
        "end_date": date(2026, 5, 18),
        "frequency": "daily",
        "send_time": "09:00",
        "weekday": None,
        "month_day": None,
        "interval_minutes": None,
        "run_date": None,
        "task_id": "task-1",
    }
    values.update(overrides)
    return SimpleNamespace(**values)


def _cron_value(trigger: CronTrigger, name: str) -> str:
    return next(str(field) for field in trigger.fields if field.name == name)


def test_register_schedule_rejects_query_without_schedule(tmp_path, monkeypatch):
    db_path = tmp_path / "state.db"
    monkeypatch.setattr(
        service,
        "load_config",
        lambda config_path="config.json": {"database": str(db_path), "llm": {"enabled": False}},
    )
    monkeypatch.setattr(service, "ensure_llm_runtime_ready", lambda config: None)
    monkeypatch.setattr(service, "parse_query", lambda query: _intent(frequency=None, send_time=None))

    with pytest.raises(ScheduleValidationError):
        service.register_schedule("plain query", config_path="ignored.json")

    assert Storage(db_path).list_tasks() == []


def test_build_trigger_rejects_missing_frequency():
    with pytest.raises(ScheduleValidationError):
        scheduler._build_trigger(_intent(frequency=None, send_time="09:00"))


def test_build_trigger_daily_cron_at_9():
    trigger = scheduler._build_trigger(_intent(frequency="daily", send_time="09:00"))

    assert isinstance(trigger, CronTrigger)
    assert _cron_value(trigger, "hour") == "9"
    assert _cron_value(trigger, "minute") == "0"


def test_build_trigger_weekly_friday_at_15():
    trigger = scheduler._build_trigger(_intent(frequency="weekly", weekday="fri", send_time="15:00"))

    assert isinstance(trigger, CronTrigger)
    assert _cron_value(trigger, "day_of_week") == "fri"
    assert _cron_value(trigger, "hour") == "15"
    assert _cron_value(trigger, "minute") == "0"


def test_build_trigger_monthly_first_day_at_9():
    trigger = scheduler._build_trigger(_intent(frequency="monthly", month_day=1, send_time="09:00"))

    assert isinstance(trigger, CronTrigger)
    assert _cron_value(trigger, "day") == "1"
    assert _cron_value(trigger, "hour") == "9"
    assert _cron_value(trigger, "minute") == "0"


def test_build_trigger_once_future_today(monkeypatch):
    class FixedDateTime(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(2026, 5, 18, 8, 0, tzinfo=tz or TZ)

    monkeypatch.setattr(scheduler, "datetime", FixedDateTime)

    trigger = scheduler._build_trigger(
        _intent(frequency="once", run_date=date(2026, 5, 18), send_time="09:00")
    )

    assert isinstance(trigger, DateTrigger)
    assert trigger.run_date == datetime(2026, 5, 18, 9, 0, tzinfo=TZ)


def test_build_trigger_once_past_today_is_rejected(monkeypatch):
    class FixedDateTime(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(2026, 5, 18, 10, 0, tzinfo=tz or TZ)

    monkeypatch.setattr(scheduler, "datetime", FixedDateTime)

    with pytest.raises(ScheduleValidationError):
        scheduler._build_trigger(_intent(frequency="once", run_date=date(2026, 5, 18), send_time="09:00"))


def test_build_trigger_minutely_interval():
    trigger = scheduler._build_trigger(_intent(frequency="minutely", interval_minutes=1, send_time=None))

    assert isinstance(trigger, IntervalTrigger)
    assert trigger.interval.total_seconds() == 60


def test_sync_jobs_from_storage_skips_legacy_unscheduled_task(tmp_path, monkeypatch):
    db_path = tmp_path / "state.db"
    storage = Storage(db_path)
    legacy = _intent(task_id="legacy", frequency=None, send_time=None)
    storage.save_task(legacy)

    background = BackgroundScheduler(timezone="Asia/Shanghai")
    background.add_job(lambda: None, "interval", seconds=60, id="legacy")
    monkeypatch.setattr(scheduler, "load_config", lambda config_path="config.json": {"database": str(db_path)})

    scheduler.sync_jobs_from_storage(background, config_path="ignored.json")

    assert background.get_job("legacy") is None
    assert storage.get_task("legacy")["last_status"] == "invalid"


def test_run_scheduled_task_uses_registered_task_id_for_incremental(tmp_path, monkeypatch):
    db_path = tmp_path / "state.db"
    storage = Storage(db_path)
    storage.save_task(_intent(frequency="minutely", send_time=None, interval_minutes=1))
    calls = {}

    def fake_run_query(query, **kwargs):
        calls.update(kwargs)
        return SimpleNamespace(records=[object()], output_path=str(tmp_path / "out.docx"))

    monkeypatch.setattr(scheduler, "load_config", lambda config_path="config.json": {"database": str(db_path)})
    monkeypatch.setattr(scheduler, "run_query", fake_run_query)

    scheduler._run_scheduled_task(task_id="task-1", query="recent server bids", config_path="ignored.json")

    assert calls["incremental"] is True
    assert calls["incremental_task_id"] == "task-1"
    task = storage.get_task("task-1")
    assert task["last_status"] == "success"
    assert task["last_output_path"].endswith("out.docx")
