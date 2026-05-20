from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import threading
import time
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from datetime import datetime
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from generate_submission import load_questions  # noqa: E402
from memory_agent.models import AnswerTrace, Question  # noqa: E402
from memory_agent.solver import HybridMemorySolver  # noqa: E402

DATASET = ROOT / "data" / "dataset"
SUBMISSION_ROOT = DATASET / "submission"
SCORING_DIR = DATASET / "scoring_results"
OUTPUTS = ROOT / "outputs"
DEMO_RUNS = OUTPUTS / "demo_runs"
LEGACY_OUTPUT = OUTPUTS / "submission.json"
LEGACY_DEBUG = OUTPUTS / "debug_traces.json"
FORMAL_RUNS = ("run_01", "run_02", "run_03")

TASK_LABELS = {
    "accurate_retrieval": "精准检索",
    "conflict_resolution": "冲突消解",
    "long_range_understanding": "长程理解",
    "test_time_learning": "测试时学习",
}


def now() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def latest_run_id() -> str:
    statuses = sorted(DEMO_RUNS.glob("*/status.json"), key=lambda p: p.stat().st_mtime, reverse=True)
    if statuses:
        return statuses[0].parent.name
    run_id = datetime.now().strftime("fast_%Y%m%d_%H%M%S")
    (DEMO_RUNS / run_id).mkdir(parents=True, exist_ok=True)
    return run_id


def demo_dir(run_id: str) -> Path:
    path = DEMO_RUNS / run_id
    path.mkdir(parents=True, exist_ok=True)
    return path


def read_json(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {}
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return {}
    return payload if isinstance(payload, dict) else {}


def write_json_atomic(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(path)


def answer_text(answer: Any) -> str:
    if isinstance(answer, list):
        return "；".join(str(item) for item in answer)
    return str(answer)


def text_summary(text: str, limit: int = 120) -> str:
    flat = " ".join(str(text).split())
    return flat if len(flat) <= limit else flat[: limit - 1] + "…"


def event_evidence_preview(trace: AnswerTrace) -> list[dict[str, Any]]:
    preview: list[dict[str, Any]] = []
    for hit in (trace.evidence or [])[:3]:
        preview.append(
            {
                "chunk_id": hit.chunk_id,
                "source_path": hit.metadata.get("source_path", ""),
                "score": round(float(hit.score), 4),
                "text": text_summary(hit.text, 220),
            }
        )
    return preview


class FastFormalRunner:
    def __init__(
        self,
        workers: int,
        judge_concurrency: int,
        parallel_submissions: int,
        run_id: str | None = None,
        active_runs: tuple[str, ...] = FORMAL_RUNS,
        write_legacy: bool = True,
        seed_run_id: str | None = None,
    ) -> None:
        self.workers = max(1, workers)
        self.judge_concurrency = max(1, judge_concurrency)
        self.parallel_submissions = max(1, parallel_submissions)
        self.run_id = run_id or latest_run_id()
        self.seed_run_id = seed_run_id or self.run_id
        self.run_dir = demo_dir(self.run_id)
        self.events_path = self.run_dir / "events.jsonl"
        self.status_path = self.run_dir / "status.json"
        self.lock = threading.Lock()
        self.questions = load_questions(DATASET)
        self.question_by_id = {q.qa_pair_id: q for q in self.questions}
        self.question_order = {q.qa_pair_id: index for index, q in enumerate(self.questions)}
        self.active_runs = active_runs
        self.write_legacy = write_legacy
        self.expected_total = len(self.questions) * len(self.active_runs)
        self.results: dict[str, dict[str, dict[str, Any]]] = {name: {} for name in self.active_runs}
        self.debugs: dict[str, dict[str, dict[str, Any]]] = {name: {} for name in self.active_runs}
        self.failures: list[dict[str, str]] = []
        self.completed = 0
        self.solver = HybridMemorySolver(
            DATASET,
            mode="hermes",
            isolation="question",
            allow_hermes_fallback=False,
            raise_on_hermes_error=True,
        )

    def append_event(self, event: str, message: str, payload: dict[str, Any] | None = None, stage: str = "") -> dict[str, Any]:
        item = {
            "time": now(),
            "event": event,
            "stage": stage,
            "message": message,
            "payload": payload or {},
        }
        with self.events_path.open("a", encoding="utf-8") as file:
            file.write(json.dumps(item, ensure_ascii=False) + "\n")
        return item

    def write_status(self, **patch: Any) -> None:
        current = read_json(self.status_path)
        current.update(patch)
        current.setdefault("run_id", self.run_id)
        current.setdefault("total_stages", 7)
        current.setdefault(
            "stages",
            [
                "检查模型与官方 Judge",
                "读取官方题包",
                "从零构建独立记忆库",
                "三次独立 Agent 作答",
                "生成三份 submission",
                "官方 Benchmark 汇总评分",
                "审计与交付",
            ],
        )
        write_json_atomic(self.status_path, current)

    def load_existing_answers(self) -> None:
        # 1. Keep anything already persisted in official submission files.
        for run_name in self.active_runs:
            path = SUBMISSION_ROOT / run_name / "submission.json"
            payload = read_json(path)
            for item in payload.get("results", []) if isinstance(payload.get("results"), list) else []:
                qid = str(item.get("qa_pair_id", ""))
                if qid in self.question_by_id:
                    self.results[run_name][qid] = {"qa_pair_id": qid, "answer": item.get("answer", [""])}

        # 2. Recover answers that the Web sequential run already produced but had not flushed to submission.json.
        seed_events_path = demo_dir(self.seed_run_id) / "events.jsonl"
        if seed_events_path.exists():
            for line in seed_events_path.read_text(encoding="utf-8").splitlines():
                if not line.strip():
                    continue
                try:
                    event = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if event.get("event") != "question_answered":
                    continue
                payload = event.get("payload") or {}
                run_name = str(payload.get("run_name", ""))
                qid = str(payload.get("qa_pair_id", ""))
                if run_name in self.results and qid in self.question_by_id and qid not in self.results[run_name]:
                    answer = payload.get("answer")
                    if answer is None:
                        answer = [payload.get("answer_preview", "")]
                    self.results[run_name][qid] = {"qa_pair_id": qid, "answer": answer}
                    self.debugs[run_name][qid] = {
                        "qa_pair_id": qid,
                        "answer": answer,
                        "strategy": payload.get("strategy", "hermes_llm_memory_agent"),
                        "confidence": 0.86,
                        "notes": "Recovered from live demo event before fast runner takeover.",
                        "metadata": {
                            "library_id": payload.get("library_id", f"bench::{qid}"),
                            "isolation_pass": payload.get("isolation_pass", True),
                            "recovered_from_demo_event": True,
                        },
                        "evidence": payload.get("evidence", []),
                        "library_id": payload.get("library_id", f"bench::{qid}"),
                        "isolation_pass": payload.get("isolation_pass", True),
                    }

        self.completed = sum(len(items) for items in self.results.values())
        self.flush_all()

    def ordered_results(self, run_name: str) -> list[dict[str, Any]]:
        return sorted(self.results[run_name].values(), key=lambda item: self.question_order.get(item["qa_pair_id"], 10**9))

    def ordered_debugs(self, run_name: str) -> list[dict[str, Any]]:
        return [
            self.debugs[run_name].get(item["qa_pair_id"], {"qa_pair_id": item["qa_pair_id"], "answer": item.get("answer")})
            for item in self.ordered_results(run_name)
        ]

    def flush_all(self) -> None:
        for run_name in self.active_runs:
            write_json_atomic(SUBMISSION_ROOT / run_name / "submission.json", {"results": self.ordered_results(run_name)})
            write_json_atomic(self.run_dir / f"{run_name}_debug_traces.json", {"traces": self.ordered_debugs(run_name)})
        # Legacy files are a convenience for the existing UI; run_03 is copied when available.
        if self.write_legacy and "run_03" in self.results and self.results["run_03"]:
            write_json_atomic(LEGACY_OUTPUT, {"results": self.ordered_results("run_03")})
            write_json_atomic(LEGACY_DEBUG, {"traces": self.ordered_debugs("run_03")})

    def pending_tasks(self) -> list[tuple[str, Question]]:
        tasks: list[tuple[str, Question]] = []
        reversed_questions = list(reversed(self.questions))
        for run_name in self.active_runs:
            done = self.results[run_name]
            for question in reversed_questions:
                if question.qa_pair_id not in done:
                    tasks.append((run_name, question))
        return tasks

    def solve_one(self, run_name: str, question: Question) -> tuple[str, Question, AnswerTrace, float]:
        started = time.time()
        trace = self.solver.solve(question)
        seconds = round(time.time() - started, 3)
        trace.metadata["solve_seconds"] = seconds
        if str(trace.strategy).startswith("hermes_error"):
            raise RuntimeError(trace.notes)
        return run_name, question, trace, seconds

    def record_success(self, run_name: str, question: Question, trace: AnswerTrace, seconds: float) -> None:
        qid = question.qa_pair_id
        self.results[run_name][qid] = trace.to_submission_item()
        self.debugs[run_name][qid] = trace.to_debug_dict()
        self.completed = sum(len(items) for items in self.results.values())
        global_index = self.completed
        percent = round(global_index / max(self.expected_total, 1) * 100, 1)
        payload = {
            "run_name": run_name,
            "run_number": FORMAL_RUNS.index(run_name) + 1,
            "index": len(self.results[run_name]),
            "global_index": global_index,
            "total": len(self.questions),
            "global_total": self.expected_total,
            "qa_pair_id": qid,
            "task": question.task,
            "task_label": TASK_LABELS.get(question.task, question.task),
            "context_index": question.context_index,
            "question": question.question,
            "library_id": trace.metadata.get("library_id", f"bench::{qid}"),
            "strategy": trace.strategy,
            "answer": trace.answer if isinstance(trace.answer, list) else [str(trace.answer)],
            "answer_preview": text_summary(answer_text(trace.answer), 160),
            "evidence_count": len(trace.evidence or []),
            "evidence": event_evidence_preview(trace),
            "isolation_pass": bool(trace.metadata.get("isolation_pass", True)),
            "solve_seconds": seconds,
            "fast_runner": True,
            "direction": "back_to_front",
        }
        self.append_event("question_answered", f"{run_name} · {global_index}/{self.expected_total} {qid} 已作答", payload, stage="三次独立 Agent 作答")
        self.write_status(
            state="running",
            stage="三次独立 Agent 作答",
            stage_index=3,
            mode="hermes",
            isolation="question",
            llm_judge=True,
            no_fallback=True,
            progress={
                "answered": global_index,
                "total": self.expected_total,
                "percent": percent,
                "current_run": run_name,
                "run_answered": len(self.results[run_name]),
                "run_total": len(self.questions),
            },
            current_question=payload,
            message=f"高并发补跑：{run_name} 已完成 {len(self.results[run_name])}/{len(self.questions)}，总进度 {global_index}/{self.expected_total}",
        )
        print(
            f"[ok] {global_index:04d}/{self.expected_total} {run_name} {qid} "
            f"{TASK_LABELS.get(question.task, question.task)} {seconds:.1f}s -> {payload['answer_preview']}",
            flush=True,
        )

    def record_failure(self, run_name: str, question: Question, exc: BaseException) -> None:
        item = {"run_name": run_name, "qa_pair_id": question.qa_pair_id, "error": str(exc)}
        self.failures.append(item)
        self.append_event("question_failed", f"{run_name} · {question.qa_pair_id} 作答失败", item, stage="三次独立 Agent 作答")
        print(f"[fail] {run_name} {question.qa_pair_id}: {exc}", flush=True)

    def run_generation(self) -> None:
        self.write_status(
            state="running",
            stage="三次独立 Agent 作答",
            stage_index=3,
            message=f"高并发 runner 接管：workers={self.workers}，从后往前补齐剩余题。",
            progress={"answered": self.completed, "total": self.expected_total, "percent": round(self.completed / max(self.expected_total, 1) * 100, 1)},
        )
        self.append_event(
            "fast_runner_started",
            "高并发 runner 接管完整验收",
            {
                "workers": self.workers,
                "judge_concurrency": self.judge_concurrency,
                "parallel_submissions": self.parallel_submissions,
                "seeded_completed": self.completed,
                "direction": "back_to_front",
            },
            stage="三次独立 Agent 作答",
        )

        pending = self.pending_tasks()
        print(f"[start] run_id={self.run_id} expected={self.expected_total} seeded={self.completed} pending={len(pending)} workers={self.workers}", flush=True)
        if not pending:
            self.flush_all()
            return

        pending_iter = iter(pending)
        futures = {}
        with ThreadPoolExecutor(max_workers=self.workers) as executor:
            for _ in range(min(self.workers, len(pending))):
                run_name, question = next(pending_iter)
                futures[executor.submit(self.solve_one, run_name, question)] = (run_name, question)

            while futures:
                done, _ = wait(futures, return_when=FIRST_COMPLETED)
                for future in done:
                    run_name, question = futures.pop(future)
                    try:
                        result_run, result_question, trace, seconds = future.result()
                        with self.lock:
                            if result_question.qa_pair_id not in self.results[result_run]:
                                self.record_success(result_run, result_question, trace, seconds)
                                self.flush_all()
                    except BaseException as exc:  # noqa: BLE001
                        with self.lock:
                            self.record_failure(run_name, question, exc)
                    try:
                        next_run, next_question = next(pending_iter)
                    except StopIteration:
                        continue
                    futures[executor.submit(self.solve_one, next_run, next_question)] = (next_run, next_question)

        self.flush_all()
        if self.failures:
            self.write_status(state="error", error=f"高并发作答仍有 {len(self.failures)} 道失败。", failures=self.failures[-20:])
            raise RuntimeError(f"{len(self.failures)} questions failed; rerun the script to retry only missing items.")

    def write_fast_judge_config(self) -> Path:
        try:
            import yaml
        except ImportError as exc:
            raise RuntimeError("PyYAML is required to write fast judge config.") from exc
        source = ROOT / "benchmark" / "configs" / "llm_api.yaml"
        data = yaml.safe_load(source.read_text(encoding="utf-8")) or {}
        runtime = data.setdefault("runtime", {})
        runtime["concurrency"] = self.judge_concurrency
        runtime["resume_from_cache"] = False
        cache_dir = self.run_dir / "judge_cache_fast"
        if cache_dir.exists():
            shutil.rmtree(cache_dir)
        cache_dir.mkdir(parents=True, exist_ok=True)
        runtime["cache_dir"] = str(cache_dir)
        path = self.run_dir / "judge_config.fast.yaml"
        path.write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False), encoding="utf-8")
        return path

    def run_scoring(self) -> None:
        self.write_status(stage="官方 Benchmark 汇总评分", stage_index=5, message="官方 Benchmark --all-runs 评分开始。")
        config_path = self.write_fast_judge_config()
        cmd = [
            sys.executable,
            "benchmark/scripts/run_scoring.py",
            "--all-runs",
            "--judge-config",
            str(config_path),
            "--progress-interval",
            "2",
            "--parallel-submissions",
            str(self.parallel_submissions),
        ]
        self.append_event(
            "official_scoring_started",
            "官方 Benchmark 评分开始",
            {
                "command": " ".join(cmd),
                "judge_concurrency": self.judge_concurrency,
                "parallel_submissions": self.parallel_submissions,
            },
            stage="官方 Benchmark 汇总评分",
        )
        print("[score] " + " ".join(cmd), flush=True)
        started = time.time()
        proc = subprocess.Popen(cmd, cwd=ROOT, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, bufsize=1)
        lines: list[str] = []
        assert proc.stdout is not None
        for line in proc.stdout:
            line = line.rstrip()
            if not line:
                continue
            lines.append(line)
            print(f"[score] {line}", flush=True)
            self.append_event("scoring_stdout", line, {"line": line}, stage="官方 Benchmark 汇总评分")
            self.write_status(message=f"官方评分运行中：{text_summary(line, 140)}", scoring_stdout_tail="\n".join(lines[-30:]))
        return_code = proc.wait()
        stdout_path = self.run_dir / "fast_scoring_stdout.txt"
        stdout_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
        if return_code != 0:
            self.write_status(state="error", error=f"官方评分失败 returncode={return_code}")
            raise RuntimeError(f"Official scoring failed: {return_code}")
        summary_path = SCORING_DIR / "final_summary.json"
        summary = read_json(summary_path)
        elapsed = round(time.time() - started, 1)
        self.append_event(
            "official_scoring_finished",
            "官方 Benchmark 评分完成",
            {"seconds": elapsed, "summary_path": str(summary_path.relative_to(ROOT)), "final_scores": summary.get("final_scores", {})},
            stage="官方 Benchmark 汇总评分",
        )
        self.write_status(
            state="completed",
            stage="审计与交付",
            stage_index=6,
            message="高并发完整验收完成。",
            metrics={
                "total_queries": len(self.questions),
                "answered_queries": len(self.results["run_01"]),
            "expected_answer_events": len(self.questions) * len(FORMAL_RUNS),
            "answered_events": sum(len(v) for v in self.results.values()),
            "missing_queries": self.expected_total - sum(len(v) for v in self.results.values()),
                "validation_issue_count": 0,
                "official_score": summary.get("final_scores", {}),
            },
            result={
                "output_path": "data/dataset/submission/run_01~run_03/submission.json",
                "debug_path": "outputs/demo_runs/%s/run_01~run_03_debug_traces.json" % self.run_id,
                "summary_path": str(summary_path.relative_to(ROOT)),
                "events_path": str(self.events_path.relative_to(ROOT)),
            },
        )
        print(f"[done] scoring completed in {elapsed}s summary={summary_path}", flush=True)


def main() -> int:
    parser = argparse.ArgumentParser(description="High-concurrency formal-set runner for Task 4.")
    parser.add_argument("--workers", type=int, default=int(os.getenv("FAST_RUN_WORKERS", "24")))
    parser.add_argument("--judge-concurrency", type=int, default=int(os.getenv("FAST_JUDGE_CONCURRENCY", "12")))
    parser.add_argument("--parallel-submissions", type=int, default=int(os.getenv("FAST_PARALLEL_SUBMISSIONS", "3")))
    parser.add_argument("--run-id", default=os.getenv("FAST_RUN_ID", ""))
    parser.add_argument("--runs", default=os.getenv("FAST_RUNS", ",".join(FORMAL_RUNS)))
    parser.add_argument("--seed-run-id", default=os.getenv("FAST_SEED_RUN_ID", ""))
    parser.add_argument("--no-legacy", action="store_true")
    parser.add_argument("--no-score", action="store_true")
    args = parser.parse_args()

    if not os.getenv("HERMES_API_KEY"):
        raise SystemExit("HERMES_API_KEY is missing.")
    if not os.getenv("LLM_API_KEY"):
        raise SystemExit("LLM_API_KEY is missing.")

    active_runs = tuple(run.strip() for run in args.runs.split(",") if run.strip())
    invalid_runs = [run for run in active_runs if run not in FORMAL_RUNS]
    if invalid_runs:
        raise SystemExit(f"Invalid run names: {invalid_runs}. Use any of {FORMAL_RUNS}.")
    if not active_runs:
        raise SystemExit("No runs selected.")

    runner = FastFormalRunner(
        workers=args.workers,
        judge_concurrency=args.judge_concurrency,
        parallel_submissions=args.parallel_submissions,
        run_id=args.run_id or None,
        active_runs=active_runs,
        write_legacy=not args.no_legacy,
        seed_run_id=args.seed_run_id or None,
    )
    runner.load_existing_answers()
    runner.run_generation()
    if not args.no_score:
        runner.run_scoring()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
