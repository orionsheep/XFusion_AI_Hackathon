from __future__ import annotations

from datetime import date, datetime, timedelta
from pathlib import Path
import time
from zoneinfo import ZoneInfo

from .cleaning import attach_risk, deduplicate_records, filter_records
from .agent import run_agent_enrichment
from .config import LLMConfigError, ensure_llm_runtime_ready, load_config
from .intent_agent import parse_intent_with_agent
from .models import QueryIntent, RunResult, TenderRecord
from .nlp import parse_query  # Kept as a public seam for existing tests and callers.
from .sources import build_sources
from .storage import Storage
from .word import generate_report


SHANGHAI_TZ = ZoneInfo("Asia/Shanghai")


class ScheduleValidationError(ValueError, LLMConfigError):
    pass


def run_query(
    query: str,
    *,
    config_path: str | Path = "config.json",
    incremental: bool = False,
    incremental_task_id: str | None = None,
    today: date | None = None,
    intent: QueryIntent | None = None,
) -> RunResult:
    started = time.perf_counter()
    config = load_config(config_path)
    ensure_llm_runtime_ready(config)
    intent = intent or parse_intent_with_agent(query, config, today=today).intent
    source_results = [source.safe_fetch(intent) for source in build_sources(config)]
    raw_records = [record for result in source_results for record in result.records]
    filtered = filter_records(raw_records, intent)
    strict_record_count = len(filtered)
    used_loose_fallback = not filtered and bool(raw_records)
    raw_candidates = deduplicate_records(raw_records)
    records = _loose_fallback_records(raw_candidates, config) if used_loose_fallback else deduplicate_records(filtered)
    records = [attach_risk(record, today=today) for record in records]
    config["_match_stats"] = {
        "raw": len(raw_records),
        "strict": strict_record_count,
        "fallback": len(records) if used_loose_fallback else 0,
        "used_loose_fallback": used_loose_fallback,
    }
    agent_trace = run_agent_enrichment(intent, records, config, candidate_records=raw_candidates, source_results=source_results)

    storage = Storage(config.get("database", "data/state.db"))
    if incremental:
        push_task_id = incremental_task_id or intent.task_id
        records = storage.filter_new_records(push_task_id, records)

    output_path = generate_report(
        intent,
        records,
        config.get("output_dir", "outputs"),
        source_results=source_results,
        agent_trace=agent_trace,
        match_stats=config["_match_stats"],
    )
    if incremental:
        storage.mark_pushed(push_task_id, records)

    return RunResult(
        intent=intent,
        records=records,
        output_path=str(output_path),
        source_results=source_results,
        elapsed_seconds=round(time.perf_counter() - started, 2),
        scheduled=bool(intent.frequency),
        agent_trace=agent_trace,
        raw_record_count=len(raw_records),
        strict_record_count=strict_record_count,
        fallback_record_count=len(records) if used_loose_fallback else 0,
        used_loose_fallback=used_loose_fallback,
    )


def register_schedule(
    query: str,
    *,
    config_path: str | Path = "config.json",
    intent: QueryIntent | None = None,
) -> str:
    config = load_config(config_path)
    ensure_llm_runtime_ready(config)
    intent = _prepare_schedule_intent(intent or parse_intent_with_agent(query, config).intent)
    storage = Storage(config.get("database", "data/state.db"))
    return storage.save_task(intent)


def _loose_fallback_records(records: list[TenderRecord], config: dict) -> list[TenderRecord]:
    limit = int(config.get("fallback_max_records", config.get("max_results_per_source", 10)) or 10)
    fallback = records[: max(1, limit)]
    for record in fallback:
        if not record.summary.startswith("宽松匹配，需人工复核"):
            record.summary = f"宽松匹配，需人工复核：{record.summary}"
    return fallback


def _prepare_schedule_intent(intent):
    frequency = getattr(intent, "frequency", None)
    send_time = getattr(intent, "send_time", None)
    if not frequency and not send_time:
        raise ScheduleValidationError("该问题没有定时频率，请点击立即运行")

    if not frequency and send_time:
        intent = _IntentAdapter(
            intent,
            frequency="once",
            run_date=datetime.now(SHANGHAI_TZ).date(),
        )

    if getattr(intent, "frequency", None) == "once":
        _validate_once_is_future(intent)

    return intent


def _validate_once_is_future(intent) -> None:
    run_at = _once_run_at(intent)
    if run_at <= datetime.now(SHANGHAI_TZ):
        raise ScheduleValidationError("定时时间已过去，请选择未来时间")


def _once_run_at(intent) -> datetime:
    hour, minute = _parse_schedule_time(getattr(intent, "send_time", None))
    run_date = _schedule_date_from_intent(intent)
    return datetime.combine(run_date, datetime.min.time(), tzinfo=SHANGHAI_TZ).replace(hour=hour, minute=minute)


def _schedule_date_from_intent(intent) -> date:
    explicit = getattr(intent, "run_date", None)
    if explicit:
        return _coerce_date(explicit)

    today = datetime.now(SHANGHAI_TZ).date()
    raw_query = str(getattr(intent, "raw_query", ""))
    if "明天" in raw_query or "鏄庡ぉ" in raw_query:
        return today + timedelta(days=1)
    if "后天" in raw_query or "後天" in raw_query or "鍚庡ぉ" in raw_query:
        return today + timedelta(days=2)
    return today


def _coerce_date(value) -> date:
    if isinstance(value, datetime):
        return value.astimezone(SHANGHAI_TZ).date() if value.tzinfo else value.date()
    if isinstance(value, date):
        return value
    if isinstance(value, str):
        return datetime.fromisoformat(value).date()
    raise ScheduleValidationError("无法识别单次任务日期")


def _parse_schedule_time(value: str | None) -> tuple[int, int]:
    if not value:
        raise ScheduleValidationError("单次定时任务缺少发送时间")
    try:
        hour_text, minute_text = str(value).split(":", 1)
        hour = int(hour_text)
        minute = int(minute_text)
    except (TypeError, ValueError) as exc:
        raise ScheduleValidationError("发送时间必须是 HH:MM") from exc
    if not (0 <= hour <= 23 and 0 <= minute <= 59):
        raise ScheduleValidationError("发送时间必须是 HH:MM")
    return hour, minute


class _IntentAdapter:
    def __init__(self, intent, **overrides) -> None:
        self._intent = intent
        self._overrides = overrides

    def __getattr__(self, name: str):
        if name in self._overrides:
            return self._overrides[name]
        return getattr(self._intent, name)
