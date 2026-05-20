from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from backend.app.config import Settings
from backend.app.db import connect
from backend.app.services.workspace import WorkspaceService, _BatchQuestionContext


_SERVICE: WorkspaceService | None = None


def main() -> int:
    parser = argparse.ArgumentParser(description="Fill benchmark question_set.json without reading gold answers.")
    parser.add_argument("--questions", default="", help="Path to question_set.json. Defaults to */json/question_set.json.")
    parser.add_argument("--output", default="storage/hidden_eval/ralph_submission_multiprocess.json")
    parser.add_argument("--database", default="storage/app.db")
    parser.add_argument("--storage-dir", default="storage")
    parser.add_argument("--workers", type=int, default=max(1, min((os.cpu_count() or 4) - 1, 8)))
    parser.add_argument("--limit", type=int, default=0, help="Optional first-N task smoke run.")
    parser.add_argument("--use-llm", action="store_true", help="Enable evidence-grounded server-side LLM answering.")
    parser.add_argument(
        "--llm-mode",
        choices=["smart", "open_ended", "open_short", "open_short_tf", "open_short_tf_single", "all"],
        default="smart",
        help="Which task types receive LLM config when --use-llm is set.",
    )
    parser.add_argument("--llm-workers", type=int, default=8, help="Maximum worker count when --use-llm is enabled.")
    parser.add_argument("--llm-timeout", type=float, default=8.0, help="Per-task LLM timeout in seconds.")
    parser.add_argument("--llm-max-retries", type=int, default=0, help="Per-task LLM retry count.")
    parser.add_argument("--llm-evidence-chars", type=int, default=700, help="Maximum evidence characters sent to LLM.")
    parser.add_argument(
        "--smart-routing",
        action=argparse.BooleanOptionalAction,
        default=True,
        help="Skip LLM calls when deterministic retrieval is already confident.",
    )
    parser.add_argument("--gold", default="", help="Optional gold path passed only to the official evaluator.")
    parser.add_argument("--report", default="storage/hidden_eval/ralph_report_multiprocess.json")
    parser.add_argument("--evaluator-concurrency", type=int, default=24)
    args = parser.parse_args()

    root = Path.cwd()
    question_path = Path(args.questions) if args.questions else _first(root.glob("*/json/question_set.json"))
    if not question_path.exists():
        raise FileNotFoundError(f"Question set not found: {question_path}")

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)

    settings_payload = _settings_payload(args.database, args.storage_dir)
    question_set = json.loads(question_path.read_text(encoding="utf-8"))
    tasks = list(question_set.get("tasks") or [])
    if args.limit > 0:
        tasks = tasks[: args.limit]
        question_set["taskCount"] = len(tasks)
    _resolve_batch_context(tasks)
    if args.use_llm:
        _attach_llm_config(
            tasks,
            Settings(**settings_payload),
            mode=args.llm_mode,
            timeout_seconds=args.llm_timeout,
            max_retries=args.llm_max_retries,
            max_evidence_chars=args.llm_evidence_chars,
            smart_routing=args.smart_routing,
        )

    workers = max(1, int(args.workers))
    if args.use_llm:
        workers = min(workers, max(1, int(args.llm_workers)))

    started = time.perf_counter()
    answered = _answer_tasks(tasks, settings_payload, workers)
    result = dict(question_set)
    result["tasks"] = answered
    output_path.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")

    elapsed = time.perf_counter() - started
    success = sum(1 for task in answered if task.get("status") == "success")
    print(f"wrote={output_path}", flush=True)
    print(f"tasks={len(answered)} success={success} workers={workers} seconds={elapsed:.3f}", flush=True)

    if args.gold:
        report_path = Path(args.report)
        report_path.parent.mkdir(parents=True, exist_ok=True)
        _run_official_evaluator(
            gold_path=Path(args.gold),
            submission_path=output_path,
            report_path=report_path,
            concurrency=args.evaluator_concurrency,
        )
        _print_report_summary(report_path)

    return 0


def _settings_payload(database_path: str, storage_dir: str) -> dict[str, Any]:
    settings = Settings(database_path=str(Path(database_path)), storage_dir=str(Path(storage_dir)), batch_concurrency=1)
    return {
        "storage_dir": settings.storage_dir,
        "database_path": settings.database_path,
        "embedding_model": settings.embedding_model,
        "llm_model": settings.llm_model,
        "llm_base_url": settings.llm_base_url,
        "llm_api_key": settings.llm_api_key,
        "available_llm_models": settings.available_llm_models,
        "retrieval_top_k": settings.retrieval_top_k,
        "batch_concurrency": 1,
        "llm_timeout_seconds": settings.llm_timeout_seconds,
        "llm_max_retries": settings.llm_max_retries,
        "llm_retry_base_seconds": settings.llm_retry_base_seconds,
        "llm_max_in_flight": settings.llm_max_in_flight,
        "llm_top_k": settings.llm_top_k,
        "llm_max_evidence_chars": settings.llm_max_evidence_chars,
    }


def _resolve_batch_context(tasks: list[dict[str, Any]]) -> None:
    context = _BatchQuestionContext()
    for task in tasks:
        context.apply(task)
        context.remember(task)


def _attach_llm_config(
    tasks: list[dict[str, Any]],
    settings: Settings,
    mode: str,
    timeout_seconds: float = 8.0,
    max_retries: int = 0,
    max_evidence_chars: int = 700,
    smart_routing: bool = True,
) -> None:
    for task in tasks:
        question_type = str(task.get("questionType") or "")
        if mode == "smart" and question_type == "open_ended":
            continue
        if mode == "open_ended" and question_type != "open_ended":
            continue
        if mode == "open_short" and question_type not in {"open_ended", "short_answer"}:
            continue
        if mode == "open_short_tf" and question_type not in {"open_ended", "short_answer", "true_false"}:
            continue
        if mode == "open_short_tf_single" and question_type not in {
            "open_ended",
            "short_answer",
            "true_false",
            "single_choice",
        }:
            continue
        task["llm"] = {
            "enabled": True,
            "baseUrl": settings.llm_base_url,
            "model": settings.llm_model,
            "stream": False,
            "topK": settings.llm_top_k,
            "maxEvidenceChars": int(max_evidence_chars or settings.llm_max_evidence_chars),
            "timeoutSeconds": float(timeout_seconds or settings.llm_timeout_seconds),
            "maxRetries": int(max_retries),
            "retryBaseSeconds": 0,
            "smartRouting": bool(smart_routing),
        }


def _answer_tasks(tasks: list[dict[str, Any]], settings_payload: dict[str, Any], workers: int) -> list[dict[str, Any]]:
    if workers <= 1:
        _init_worker(settings_payload)
        return [_answer_one((index, task))[1] for index, task in enumerate(tasks)]

    results: list[dict[str, Any] | None] = [None] * len(tasks)
    done = 0
    with ProcessPoolExecutor(max_workers=workers, initializer=_init_worker, initargs=(settings_payload,)) as executor:
        futures = [executor.submit(_answer_one, (index, task)) for index, task in enumerate(tasks)]
        for future in as_completed(futures):
            index, task = future.result()
            results[index] = task
            done += 1
            if done == len(tasks) or done % 50 == 0:
                print(f"progress={done}/{len(tasks)}", flush=True)
    return [task for task in results if task is not None]


def _init_worker(settings_payload: dict[str, Any]) -> None:
    global _SERVICE
    settings = Settings(**settings_payload)
    service = WorkspaceService(connect(settings.database_path), settings.storage_dir, settings=settings)
    service._cached_page_rows()
    service._cached_chunk_rows()
    service._cached_fact_rows()
    _SERVICE = service


def _answer_one(payload: tuple[int, dict[str, Any]]) -> tuple[int, dict[str, Any]]:
    index, task = payload
    if _SERVICE is None:
        raise RuntimeError("Benchmark worker was not initialized.")
    answer = _SERVICE.answer_question(task)
    result = dict(task)
    result.update(answer)
    return index, result


def _run_official_evaluator(
    *,
    gold_path: Path,
    submission_path: Path,
    report_path: Path,
    concurrency: int,
) -> None:
    benchmark_dir = _first(Path.cwd().glob("*/benchmark"))
    command = [
        sys.executable,
        "-m",
        "ppt_benchmark_evaluator.cli",
        "--gold",
        str(gold_path.resolve()),
        "--submission",
        str(submission_path.resolve()),
        "--output",
        str(report_path.resolve()),
        "--concurrency",
        str(concurrency),
        "--no-progress",
    ]
    subprocess.run(command, cwd=benchmark_dir, check=True)


def _print_report_summary(report_path: Path) -> None:
    report = json.loads(report_path.read_text(encoding="utf-8"))
    metrics = report.get("metrics") or {}
    print(f"report={report_path}", flush=True)
    print(f"normalizedScore={report.get('normalizedScore')}", flush=True)
    print(f"objectiveScore={report.get('objectiveScore')}/{report.get('maxObjectiveScore')}", flush=True)
    print(f"answerMean={metrics.get('answerMean')}", flush=True)
    print(f"averageLatencyMs={metrics.get('averageLatencyMs')}", flush=True)
    print(f"successRate={metrics.get('successRate')}", flush=True)


def _first(paths: Any) -> Path:
    for path in paths:
        return Path(path)
    raise FileNotFoundError("Required benchmark path was not found.")


if __name__ == "__main__":
    raise SystemExit(main())
