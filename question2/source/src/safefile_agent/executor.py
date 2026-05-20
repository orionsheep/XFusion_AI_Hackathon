from __future__ import annotations

import json
import shutil
import uuid
from datetime import datetime, timezone
from pathlib import Path

from .models import ExecutionResult, FileOperation, OrganizationPlan
from .reporting import write_execution_report


STATE_DIR = ".safefile_agent"


def apply_plan(root: str | Path, plan: OrganizationPlan, confirm: bool = False) -> ExecutionResult:
    root_path = Path(root).expanduser().resolve()
    run_id = _new_run_id()
    operations: list[FileOperation] = []

    for move in plan.moves:
        source = _resolve_under_root(root_path, move.source)
        destination_dir = _resolve_under_root(root_path, move.target_dir)
        destination = _safe_destination(destination_dir / move.target_name)
        if not source.exists():
            operations.append(FileOperation(move.source, _relative(root_path, destination), "skipped", "source missing"))
            continue
        if source.resolve() == destination.resolve():
            operations.append(FileOperation(move.source, _relative(root_path, destination), "skipped", "already in place"))
            continue
        operations.append(FileOperation(move.source, _relative(root_path, destination), "planned", "; ".join(move.reasons)))

    if not confirm:
        return ExecutionResult(executed=False, run_id="", operations=operations)

    executed_operations: list[FileOperation] = []
    for operation in operations:
        if operation.status != "planned":
            executed_operations.append(operation)
            continue
        source = _resolve_under_root(root_path, operation.source)
        destination = _resolve_under_root(root_path, operation.destination)
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(source), str(destination))
        executed_operations.append(FileOperation(operation.source, operation.destination, "moved", operation.reason))

    log_path = _write_run_log(root_path, run_id, executed_operations)
    write_execution_report(root_path, run_id, executed_operations)
    return ExecutionResult(executed=True, run_id=run_id, operations=executed_operations, log_path=log_path)


def undo_run(root: str | Path, run_id: str) -> ExecutionResult:
    root_path = Path(root).expanduser().resolve()
    log_path = _runs_dir(root_path) / f"{run_id}.json"
    if not log_path.exists():
        raise FileNotFoundError(log_path)
    data = json.loads(log_path.read_text(encoding="utf-8"))
    operations = [FileOperation.from_dict(item) for item in data.get("operations", [])]
    undo_operations: list[FileOperation] = []

    for operation in reversed(operations):
        if operation.status != "moved":
            continue
        source = _resolve_under_root(root_path, operation.source)
        destination = _resolve_under_root(root_path, operation.destination)
        if not destination.exists():
            undo_operations.append(FileOperation(operation.destination, operation.source, "skipped", "destination missing"))
            continue
        source.parent.mkdir(parents=True, exist_ok=True)
        restore_target = _safe_destination(source)
        shutil.move(str(destination), str(restore_target))
        undo_operations.append(FileOperation(_relative(root_path, destination), _relative(root_path, restore_target), "restored", "undo"))

    return ExecutionResult(executed=True, run_id=run_id, operations=undo_operations, log_path=log_path)


def _write_run_log(root: Path, run_id: str, operations: list[FileOperation]) -> Path:
    runs_dir = _runs_dir(root)
    runs_dir.mkdir(parents=True, exist_ok=True)
    log_path = runs_dir / f"{run_id}.json"
    payload = {
        "run_id": run_id,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "operations": [operation.to_dict() for operation in operations],
    }
    log_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return log_path


def _runs_dir(root: Path) -> Path:
    return root / STATE_DIR / "runs"


def _new_run_id() -> str:
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    return f"{stamp}-{uuid.uuid4().hex[:8]}"


def _resolve_under_root(root: Path, relative: str | Path) -> Path:
    raw = Path(relative)
    path = raw if raw.is_absolute() else root / raw
    resolved = path.resolve()
    try:
        resolved.relative_to(root)
    except ValueError as exc:
        raise ValueError(f"Refusing to access path outside root: {relative}") from exc
    return resolved


def _safe_destination(path: Path) -> Path:
    if not path.exists():
        return path
    stem = path.stem
    suffix = path.suffix
    parent = path.parent
    counter = 1
    while True:
        candidate = parent / f"{stem}_{counter}{suffix}"
        if not candidate.exists():
            return candidate
        counter += 1


def _relative(root: Path, path: Path) -> str:
    return path.resolve().relative_to(root).as_posix()
