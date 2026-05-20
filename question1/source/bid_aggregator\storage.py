from __future__ import annotations

from datetime import date, datetime
from pathlib import Path
import json
import sqlite3

from .models import QueryIntent, TenderRecord


TASK_EXTRA_COLUMNS = {
    "enabled": "INTEGER NOT NULL DEFAULT 1",
    "next_run_time": "TEXT",
    "last_run_at": "TEXT",
    "last_status": "TEXT",
    "last_error": "TEXT",
    "last_output_path": "TEXT",
    "last_new_count": "INTEGER NOT NULL DEFAULT 0",
}

TASK_COLUMNS = [
    "task_id",
    "query",
    "intent_json",
    "updated_at",
    "enabled",
    "next_run_time",
    "last_run_at",
    "last_status",
    "last_error",
    "last_output_path",
    "last_new_count",
]


class Storage:
    def __init__(self, path: str | Path = "data/state.db") -> None:
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._init()

    def _connect(self) -> sqlite3.Connection:
        return sqlite3.connect(self.path)

    def _init(self) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS pushed_records (
                    task_id TEXT NOT NULL,
                    record_hash TEXT NOT NULL,
                    pushed_at TEXT NOT NULL,
                    PRIMARY KEY (task_id, record_hash)
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS tasks (
                    task_id TEXT PRIMARY KEY,
                    query TEXT NOT NULL,
                    intent_json TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
            self._ensure_task_columns(conn)

    def _ensure_task_columns(self, conn: sqlite3.Connection) -> None:
        existing = {row[1] for row in conn.execute("PRAGMA table_info(tasks)")}
        for name, ddl in TASK_EXTRA_COLUMNS.items():
            if name not in existing:
                conn.execute(f"ALTER TABLE tasks ADD COLUMN {name} {ddl}")

    def filter_new_records(self, task_id: str, records: list[TenderRecord]) -> list[TenderRecord]:
        if not records:
            return []
        hashes = [record.content_hash for record in records]
        placeholders = ",".join("?" for _ in hashes)
        with self._connect() as conn:
            existing = {
                row[0]
                for row in conn.execute(
                    f"SELECT record_hash FROM pushed_records WHERE task_id = ? AND record_hash IN ({placeholders})",
                    [task_id, *hashes],
                )
            }
        return [record for record in records if record.content_hash not in existing]

    def mark_pushed(self, task_id: str, records: list[TenderRecord]) -> None:
        now = datetime.now().isoformat(timespec="seconds")
        with self._connect() as conn:
            conn.executemany(
                "INSERT OR IGNORE INTO pushed_records (task_id, record_hash, pushed_at) VALUES (?, ?, ?)",
                [(task_id, record.content_hash, now) for record in records],
            )

    def save_task(self, intent: QueryIntent) -> str:
        now = datetime.now().isoformat(timespec="seconds")
        payload = {
            "raw_query": intent.raw_query,
            "keyword": intent.keyword,
            "region": intent.region,
            "province": getattr(intent, "province", None),
            "city": getattr(intent, "city", None),
            "district": getattr(intent, "district", None),
            "start_date": intent.start_date.isoformat(),
            "end_date": intent.end_date.isoformat(),
            "frequency": intent.frequency,
            "send_time": intent.send_time,
            "weekday": getattr(intent, "weekday", None),
            "month_day": getattr(intent, "month_day", None),
            "interval_minutes": getattr(intent, "interval_minutes", None),
            "run_date": _json_value(getattr(intent, "run_date", None)),
        }
        task_id = str(getattr(intent, "task_id"))
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO tasks (task_id, query, intent_json, created_at, updated_at, enabled)
                VALUES (?, ?, ?, ?, ?, 1)
                ON CONFLICT(task_id) DO UPDATE SET
                    query = excluded.query,
                    intent_json = excluded.intent_json,
                    updated_at = excluded.updated_at,
                    enabled = 1
                """,
                (task_id, intent.raw_query, json.dumps(payload, ensure_ascii=False), now, now),
            )
        return task_id

    def list_tasks(self) -> list[dict[str, str]]:
        with self._connect() as conn:
            rows = conn.execute(
                f"SELECT {', '.join(TASK_COLUMNS)} FROM tasks ORDER BY updated_at DESC"
            ).fetchall()
        return [_task_row_to_dict(row) for row in rows]

    def get_task(self, task_id: str) -> dict[str, str] | None:
        with self._connect() as conn:
            row = conn.execute(
                f"SELECT {', '.join(TASK_COLUMNS)} FROM tasks WHERE task_id = ? LIMIT 1",
                (task_id,),
            ).fetchone()
        if not row:
            return None
        return _task_row_to_dict(row)

    def update_task_schedule(
        self,
        task_id: str,
        *,
        next_run_time: datetime | str | None,
        status: str,
        error: str | None = None,
    ) -> None:
        now = datetime.now().isoformat(timespec="seconds")
        with self._connect() as conn:
            conn.execute(
                """
                UPDATE tasks
                SET next_run_time = ?, last_status = ?, last_error = ?, updated_at = ?
                WHERE task_id = ?
                """,
                (_json_value(next_run_time), status, error, now, task_id),
            )

    def record_task_run(
        self,
        task_id: str,
        *,
        status: str,
        output_path: str | None = None,
        error: str | None = None,
        new_count: int = 0,
        next_run_time: datetime | str | None = None,
    ) -> None:
        now = datetime.now().isoformat(timespec="seconds")
        with self._connect() as conn:
            conn.execute(
                """
                UPDATE tasks
                SET last_run_at = ?,
                    last_status = ?,
                    last_error = ?,
                    last_output_path = ?,
                    last_new_count = ?,
                    next_run_time = ?,
                    updated_at = ?
                WHERE task_id = ?
                """,
                (now, status, error, output_path, int(new_count), _json_value(next_run_time), now, task_id),
            )

    def task_exists(self, task_id: str) -> bool:
        with self._connect() as conn:
            row = conn.execute("SELECT 1 FROM tasks WHERE task_id = ? LIMIT 1", (task_id,)).fetchone()
        return bool(row)

    def delete_task(self, task_id: str) -> bool:
        with self._connect() as conn:
            task_deleted = conn.execute("DELETE FROM tasks WHERE task_id = ?", (task_id,)).rowcount
            conn.execute("DELETE FROM pushed_records WHERE task_id = ?", (task_id,))
        return task_deleted > 0


def _json_value(value) -> str | int | float | bool | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, date):
        return value.isoformat()
    return value


def _task_row_to_dict(row) -> dict[str, str]:
    task = dict(zip(TASK_COLUMNS, row))
    task["enabled"] = bool(task.get("enabled"))
    return task
