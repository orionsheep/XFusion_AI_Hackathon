from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

from .evaluator import evaluate


DEFAULT_JUDGE_CONFIG = Path(__file__).resolve().parents[1] / "llm_judge_config.json"


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate a filled PPT benchmark question-set JSON.")
    parser.add_argument("--submission", required=True, help="Path to the participant-filled question-set JSON.")
    parser.add_argument("--gold", required=True, help="Path to the answer-set JSON used by benchmark.")
    parser.add_argument("--judge-config", help="Optional LLM judge config JSON. Defaults to ./llm_judge_config.json when present.")
    parser.add_argument("--output", help="Optional output report JSON path.")
    parser.add_argument("--concurrency", type=int, default=24, help="Number of concurrent scoring workers. Defaults to 24 for the configured LLM gateway.")
    parser.add_argument("--no-progress", action="store_true", help="Disable stderr progress bar.")
    args = parser.parse_args()

    submission = _read_json(args.submission)
    gold = _read_json(args.gold)

    judge_config = _read_judge_config(args.judge_config)
    progress = None if args.no_progress else ProgressBar()
    started = time.perf_counter()
    report = evaluate(
        submission,
        gold,
        submission,
        judge_config=judge_config,
        progress_callback=progress,
        concurrency=args.concurrency,
    )
    elapsed_seconds = time.perf_counter() - started
    if progress:
        progress.finish(elapsed_seconds)
    report["elapsedSeconds"] = round(elapsed_seconds, 3)
    report["concurrency"] = args.concurrency
    report["totalScore"] = report.get("normalizedScore")
    payload = json.dumps(report, ensure_ascii=False, indent=2)

    if args.output:
        Path(args.output).write_text(payload + "\n", encoding="utf-8")
        print(
            json.dumps(
                {
                    "output": args.output,
                    "itemCount": len(report.get("items", [])),
                    "objectiveScore": report.get("objectiveScore"),
                    "maxObjectiveScore": report.get("maxObjectiveScore"),
                    "normalizedScore": report.get("normalizedScore"),
                    "totalScore": report.get("totalScore"),
                    "elapsedSeconds": report.get("elapsedSeconds"),
                    "concurrency": args.concurrency,
                    "moduleScores": report.get("moduleScores"),
                    "scoringNotes": report.get("scoringNotes", []),
                },
                ensure_ascii=False,
                indent=2,
            )
        )
    else:
        print(payload)


def _read_json(path: str) -> dict:
    with open(path, "r", encoding="utf-8") as file:
        return json.load(file)


def _read_judge_config(path: str | None) -> dict | None:
    if path:
        return _read_json(path)
    if DEFAULT_JUDGE_CONFIG.exists():
        return _read_json(str(DEFAULT_JUDGE_CONFIG))
    return None


class ProgressBar:
    def __init__(self, width: int = 28, min_interval_seconds: float = 0.2) -> None:
        self.width = width
        self.min_interval_seconds = min_interval_seconds
        self.started = time.perf_counter()
        self.last_render = 0.0

    def __call__(self, current: int, total: int, item: dict) -> None:
        now = time.perf_counter()
        if current < total and now - self.last_render < self.min_interval_seconds:
            return
        self.last_render = now
        ratio = 1.0 if total == 0 else current / total
        filled = int(self.width * ratio)
        bar = "#" * filled + "-" * (self.width - filled)
        elapsed = now - self.started
        rate = current / elapsed if elapsed > 0 else 0.0
        eta = (total - current) / rate if rate > 0 else 0.0
        message = (
            f"\r[{bar}] {current}/{total} "
            f"{ratio * 100:6.2f}% "
            f"elapsed {elapsed:7.1f}s eta {eta:7.1f}s "
            f"last_id={item.get('id')}"
        )
        sys.stderr.write(message)
        sys.stderr.flush()

    def finish(self, elapsed_seconds: float) -> None:
        sys.stderr.write(f"\nDone in {elapsed_seconds:.3f}s.\n")
        sys.stderr.flush()


if __name__ == "__main__":
    main()
