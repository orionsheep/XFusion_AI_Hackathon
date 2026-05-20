from __future__ import annotations

from datetime import date, datetime, time, timedelta
import json
from pathlib import Path
import re
from zoneinfo import ZoneInfo

from apscheduler.jobstores.base import JobLookupError
from apscheduler.jobstores.sqlalchemy import SQLAlchemyJobStore
from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.date import DateTrigger
from apscheduler.triggers.interval import IntervalTrigger

from .config import ensure_llm_runtime_ready, load_config
from .models import QueryIntent
from .service import ScheduleValidationError, run_query
from .storage import Storage

SHANGHAI_TZ = ZoneInfo("Asia/Shanghai")
_WEB_SCHEDULER: BackgroundScheduler | None = None
_WEB_CONFIG_PATH = "config.json"


class ScheduleBindResult(dict):
    def __bool__(self) -> bool:
        return bool(self.get("bound"))


def create_scheduler(config_path: str = "config.json") -> BackgroundScheduler:
    config = load_config(config_path)
    ensure_llm_runtime_ready(config)
    scheduler = BackgroundScheduler(
        timezone="Asia/Shanghai",
        jobstores={"default": SQLAlchemyJobStore(url=_jobstore_url(config))},
        job_defaults={
            "coalesce": True,
            "max_instances": 1,
            "misfire_grace_time": 600,
        },
    )
    sync_jobs_from_storage(scheduler, config_path)
    return scheduler


def sync_jobs_from_storage(scheduler: BackgroundScheduler, config_path: str = "config.json") -> None:
    config = load_config(config_path)
    storage = Storage(config.get("database", "data/state.db"))
    desired_ids: set[str] = set()

    for task in storage.list_tasks():
        if not task.get("enabled", True):
            continue
        try:
            intent = _intent_from_task(task)
            result = _upsert_job(scheduler, intent, config_path)
        except ScheduleValidationError as exc:
            storage.update_task_schedule(
                task["task_id"],
                next_run_time=None,
                status="invalid",
                error=_safe_error_message(exc),
            )
            continue
        if result.get("bound"):
            desired_ids.add(task["task_id"])

    for job in scheduler.get_jobs():
        if job.id not in desired_ids:
            scheduler.remove_job(job.id)


def start_web_scheduler(config_path: str = "config.json") -> BackgroundScheduler:
    global _WEB_SCHEDULER, _WEB_CONFIG_PATH
    _WEB_CONFIG_PATH = config_path
    if _WEB_SCHEDULER and _WEB_SCHEDULER.running:
        return _WEB_SCHEDULER
    _WEB_SCHEDULER = create_scheduler(config_path)
    _WEB_SCHEDULER.start()
    return _WEB_SCHEDULER


def stop_web_scheduler() -> None:
    global _WEB_SCHEDULER
    if _WEB_SCHEDULER and _WEB_SCHEDULER.running:
        _WEB_SCHEDULER.shutdown(wait=False)
    _WEB_SCHEDULER = None


def upsert_task_job(task_id: str, *, config_path: str = "config.json") -> ScheduleBindResult:
    scheduler = _WEB_SCHEDULER
    if not scheduler or not scheduler.running:
        return ScheduleBindResult({"bound": False, "next_run_time": None, "message": "内置调度器未运行"})
    config = load_config(config_path)
    storage = Storage(config.get("database", "data/state.db"))
    task = storage.get_task(task_id)
    if not task:
        return ScheduleBindResult({"bound": False, "next_run_time": None, "message": "未找到定时任务"})
    try:
        intent = _intent_from_task(task)
        return _upsert_job(scheduler, intent, config_path)
    except ScheduleValidationError as exc:
        storage.update_task_schedule(
            task_id,
            next_run_time=None,
            status="invalid",
            error=_safe_error_message(exc),
        )
        return ScheduleBindResult({"bound": False, "next_run_time": None, "message": str(exc)})


def remove_task_job(task_id: str) -> bool:
    scheduler = _WEB_SCHEDULER
    if not scheduler or not scheduler.running:
        return False
    try:
        scheduler.remove_job(task_id, jobstore="default")
    except JobLookupError:
        return False
    return True


def _upsert_job(scheduler: BackgroundScheduler, intent: QueryIntent, config_path: str) -> ScheduleBindResult:
    trigger = _build_trigger(intent)
    next_run_time = trigger.get_next_fire_time(None, datetime.now(SHANGHAI_TZ))
    scheduler.add_job(
        _run_scheduled_task,
        trigger=trigger,
        id=intent.task_id,
        replace_existing=True,
        kwargs={"task_id": intent.task_id, "query": intent.raw_query, "config_path": config_path},
    )
    config = load_config(config_path)
    storage = Storage(config.get("database", "data/state.db"))
    storage.update_task_schedule(
        intent.task_id,
        next_run_time=next_run_time,
        status="scheduled",
        error=None,
    )
    next_run_text = next_run_time.isoformat() if next_run_time else None
    return ScheduleBindResult({"bound": True, "next_run_time": next_run_text, "message": "定时任务已绑定调度器"})


def _run_scheduled_task(*, task_id: str, query: str, config_path: str) -> None:
    config = load_config(config_path)
    storage = Storage(config.get("database", "data/state.db"))
    if not storage.task_exists(task_id):
        if _WEB_SCHEDULER and _WEB_SCHEDULER.running:
            try:
                _WEB_SCHEDULER.remove_job(task_id, jobstore="default")
            except JobLookupError:
                pass
        return

    try:
        result = run_query(query, config_path=config_path, incremental=True, incremental_task_id=task_id)
    except Exception as exc:
        storage.record_task_run(
            task_id,
            status="failed",
            error=_safe_error_message(exc),
            new_count=0,
            next_run_time=_current_job_next_run_time(task_id),
        )
        raise
    storage.record_task_run(
        task_id,
        status="success",
        output_path=result.output_path,
        error=None,
        new_count=len(result.records),
        next_run_time=_current_job_next_run_time(task_id),
    )


def _build_trigger(intent: QueryIntent):
    frequency = getattr(intent, "frequency", None)
    if not frequency:
        raise ScheduleValidationError("该任务缺少定时频率，不能创建定时任务")
    frequency = str(frequency).lower()

    if frequency == "minutely":
        interval_minutes = int(getattr(intent, "interval_minutes", None) or 1)
        if interval_minutes <= 0:
            raise ScheduleValidationError("分钟间隔必须大于 0")
        return IntervalTrigger(minutes=interval_minutes, timezone=SHANGHAI_TZ)

    hour, minute = _parse_time(getattr(intent, "send_time", None))
    if frequency == "daily":
        return CronTrigger(hour=hour, minute=minute, timezone=SHANGHAI_TZ)
    if frequency == "weekly":
        weekday = str(getattr(intent, "weekday", None) or "mon").lower()
        return CronTrigger(day_of_week=weekday, hour=hour, minute=minute, timezone=SHANGHAI_TZ)
    if frequency == "monthly":
        month_day = int(getattr(intent, "month_day", None) or 1)
        return CronTrigger(day=month_day, hour=hour, minute=minute, timezone=SHANGHAI_TZ)
    if frequency == "once":
        return DateTrigger(run_date=_once_run_date(intent), timezone=SHANGHAI_TZ)
    raise ScheduleValidationError(f"不支持的定时频率: {frequency}")


def _once_run_date(intent: QueryIntent) -> datetime:
    now = datetime.now(SHANGHAI_TZ)
    explicit_date = getattr(intent, "run_date", None)
    if explicit_date:
        run_day = _coerce_date(explicit_date)
    else:
        day_offset = 0
        raw_query = str(getattr(intent, "raw_query", ""))
        if "明天" in raw_query or "鏄庡ぉ" in raw_query:
            day_offset = 1
        elif "后天" in raw_query or "後天" in raw_query or "鍚庡ぉ" in raw_query:
            day_offset = 2
        run_day = (now + timedelta(days=day_offset)).date()

    hour, minute = _parse_time(getattr(intent, "send_time", None))
    run_dt = datetime.combine(run_day, time(hour=hour, minute=minute), tzinfo=SHANGHAI_TZ)
    if run_dt <= now:
        raise ScheduleValidationError("定时时间已过去，请选择未来时间")
    return run_dt


def _jobstore_url(config: dict) -> str:
    configured = str(config.get("scheduler_jobstore") or "").strip()
    if configured:
        path = Path(configured)
    else:
        state_db = Path(config.get("database", "data/state.db"))
        path = state_db.with_name("scheduler_jobs.sqlite")
    path.parent.mkdir(parents=True, exist_ok=True)
    resolved = path.resolve().as_posix()
    return f"sqlite:///{resolved}"


def _intent_from_task(task: dict[str, str]) -> QueryIntent:
    payload = json.loads(task["intent_json"])
    base = QueryIntent(
        raw_query=payload["raw_query"],
        keyword=payload["keyword"],
        region=payload.get("region"),
        start_date=datetime.fromisoformat(payload["start_date"]).date(),
        end_date=datetime.fromisoformat(payload["end_date"]).date(),
        frequency=payload.get("frequency"),
        send_time=payload.get("send_time"),
        province=payload.get("province"),
        city=payload.get("city"),
        district=payload.get("district"),
    )
    return _StoredIntent(
        base,
        task_id=task["task_id"],
        weekday=payload.get("weekday"),
        month_day=payload.get("month_day"),
        interval_minutes=payload.get("interval_minutes"),
        run_date=payload.get("run_date"),
    )


def _parse_time(value: str | None) -> tuple[int, int]:
    if not value:
        return 9, 0
    try:
        hour, minute = str(value).split(":", 1)
        parsed = int(hour), int(minute)
    except (TypeError, ValueError) as exc:
        raise ScheduleValidationError("发送时间必须是 HH:MM") from exc
    if not (0 <= parsed[0] <= 23 and 0 <= parsed[1] <= 59):
        raise ScheduleValidationError("发送时间必须是 HH:MM")
    return parsed


def _coerce_date(value) -> date:
    if isinstance(value, date) and not isinstance(value, datetime):
        return value
    if isinstance(value, datetime):
        return value.astimezone(SHANGHAI_TZ).date() if value.tzinfo else value.date()
    if isinstance(value, str):
        return datetime.fromisoformat(value).date()
    raise ScheduleValidationError("无法识别单次任务日期")


def _current_job_next_run_time(task_id: str) -> str | None:
    if not _WEB_SCHEDULER:
        return None
    try:
        job = _WEB_SCHEDULER.get_job(task_id)
    except Exception:
        return None
    if not job or not getattr(job, "next_run_time", None):
        return None
    return job.next_run_time.isoformat()


def _safe_error_message(exc: BaseException) -> str:
    text = f"{type(exc).__name__}: {exc}"
    text = re.sub(r"sk-[A-Za-z0-9_-]+", "sk-***", text)
    text = re.sub(r"(SESSIONID=)[^;\s]+", r"\1***", text, flags=re.IGNORECASE)
    text = re.sub(r"(Authorization:\s*Bearer\s+)[A-Za-z0-9._-]+", r"\1***", text, flags=re.IGNORECASE)
    text = re.sub(r"(token=)[^&\s]+", r"\1***", text, flags=re.IGNORECASE)
    return text[:500]


class _StoredIntent:
    def __init__(self, intent: QueryIntent, *, task_id: str, **overrides) -> None:
        self._intent = intent
        self._task_id = task_id
        self._overrides = overrides

    @property
    def task_id(self) -> str:
        return self._task_id

    def __getattr__(self, name: str):
        if name in self._overrides:
            return self._overrides[name]
        return getattr(self._intent, name)
