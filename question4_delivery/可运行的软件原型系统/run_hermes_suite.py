from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

from generate_submission import generate, load_questions
from memory_agent.models import Question
from memory_agent.hermes_client import HermesChatClient


ROOT = Path(__file__).resolve().parent
BENCHMARK_ROOT = ROOT / "benchmark"
if str(BENCHMARK_ROOT) not in sys.path:
    sys.path.insert(0, str(BENCHMARK_ROOT))

from scorer.validation.schema import validate_submission_schema  # noqa: E402


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Probe Hermes, generate a Task 4 submission, validate it, and run rule-only scoring when answers are available."
    )
    parser.add_argument("--dataset", default="data/dataset", help="Dataset directory with reference/*/questions.json.")
    parser.add_argument("--out", default="outputs/submission.json", help="Final submission path written after checks pass.")
    parser.add_argument("--debug", default="outputs/debug_traces.json", help="Final debug trace path written after checks pass.")
    parser.add_argument("--temp-dir", default="/tmp/xfusion_hermes_suite", help="Temporary working directory.")
    parser.add_argument("--scoring-dir", default="/tmp/xfusion_hermes_scoring", help="Rule-only scoring output directory.")
    parser.add_argument("--skip-probe", action="store_true", help="Skip the quick Hermes connectivity probe.")
    parser.add_argument("--skip-score", action="store_true", help="Skip rule-only scoring even if answers.json files exist.")
    parser.add_argument("--keep-temp", action="store_true", help="Keep temporary submission/debug files.")
    return parser


def run_probe() -> dict[str, Any]:
    client = HermesChatClient()
    if not client.config.api_key:
        raise SystemExit(f"Missing API key. Export {client.config.api_key_env} before running Hermes suite.")
    response = client.complete(
        [
            {"role": "system", "content": "Return strict JSON only."},
            {"role": "user", "content": 'Reply with {"answer":["ok"]} if you can read this.'},
        ],
        response_format_json=True,
    )
    payload = json.loads(response)
    if payload.get("answer") != ["ok"]:
        raise SystemExit(f"Hermes probe returned an unexpected payload: {response[:300]}")
    return {"config": client.config.public_dict(), "response": payload}


def validate_generated_submission(dataset_dir: Path, submission_path: Path, debug_path: Path) -> dict[str, Any]:
    submission = json.loads(submission_path.read_text(encoding="utf-8"))
    validate_submission_schema(submission)

    questions = load_questions(dataset_dir)
    results = submission.get("results", [])
    result_ids = [item.get("qa_pair_id") for item in results if isinstance(item, dict)]
    expected_ids = [question.qa_pair_id for question in questions]
    missing_ids = sorted(set(expected_ids) - set(result_ids))
    duplicate_count = len(result_ids) - len(set(result_ids))
    if missing_ids:
        raise SystemExit(f"Generated submission is missing {len(missing_ids)} questions, first={missing_ids[:5]}")
    if duplicate_count:
        raise SystemExit(f"Generated submission has {duplicate_count} duplicate qa_pair_id entries.")

    debug_text = debug_path.read_text(encoding="utf-8")
    if "sample_reference_adapter" in debug_text:
        raise SystemExit("Hermes debug trace contains sample_reference_adapter, which is forbidden in hermes mode.")

    return {
        "question_count": len(questions),
        "result_count": len(results),
        "missing_queries": len(missing_ids),
        "duplicate_entries": duplicate_count,
    }


def has_answer_files(dataset_dir: Path) -> bool:
    reference_dir = dataset_dir / "reference"
    return any(path.name == "answers.json" for path in reference_dir.glob("*/answers.json"))


def scoring_output_name(submission_path: Path) -> str:
    if submission_path.name == "submission.json" and submission_path.parent.name:
        return submission_path.parent.name
    return submission_path.stem


def run_rule_only_scoring(dataset_dir: Path, submission_path: Path, scoring_dir: Path) -> dict[str, Any]:
    command = [
        sys.executable,
        "benchmark/scripts/run_scoring.py",
        "--answers",
        str(dataset_dir / "reference"),
        "--submission",
        str(submission_path),
        "--output-dir",
        str(scoring_dir),
        "--no-llm-judge",
        "--progress-interval",
        "30",
    ]
    proc = subprocess.run(
        command,
        cwd=ROOT,
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        timeout=240,
    )
    if proc.returncode != 0:
        raise SystemExit(f"Rule-only scoring failed with exit code {proc.returncode}:\n{proc.stdout}")

    summary_path = scoring_dir / scoring_output_name(submission_path) / "summary.json"
    if not summary_path.exists():
        raise SystemExit(f"Rule-only scoring did not write expected summary: {summary_path}")
    summary = json.loads(summary_path.read_text(encoding="utf-8"))
    missing_queries = int(summary.get("missing_queries", 0))
    validation_issue_count = int(summary.get("validation_issue_count", 0))
    if missing_queries != 0 or validation_issue_count != 0:
        raise SystemExit(
            "Rule-only scoring checks failed: "
            f"missing_queries={missing_queries}, validation_issue_count={validation_issue_count}, "
            f"summary={summary_path}"
        )
    return {
        "summary_path": str(summary_path),
        "total_queries": summary.get("total_queries"),
        "answered_queries": summary.get("answered_queries"),
        "missing_queries": missing_queries,
        "validation_issue_count": validation_issue_count,
        "task_overview": summary.get("task_overview", {}),
    }


def copy_checked_outputs(temp_submission: Path, temp_debug: Path, final_submission: Path, final_debug: Path) -> None:
    final_submission.parent.mkdir(parents=True, exist_ok=True)
    final_debug.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(temp_submission, final_submission)
    shutil.copyfile(temp_debug, final_debug)


def print_generation_progress(index: int, total: int, question: Question, strategy: str) -> None:
    print(
        f"[generate] {index}/{total} qa_pair_id={question.qa_pair_id} "
        f"task={question.task} strategy={strategy}",
        flush=True,
    )


def main() -> int:
    args = build_parser().parse_args()
    dataset_dir = (ROOT / args.dataset).resolve() if not Path(args.dataset).is_absolute() else Path(args.dataset)
    final_submission = (ROOT / args.out).resolve() if not Path(args.out).is_absolute() else Path(args.out)
    final_debug = (ROOT / args.debug).resolve() if not Path(args.debug).is_absolute() else Path(args.debug)
    temp_dir = Path(args.temp_dir)
    scoring_dir = Path(args.scoring_dir)
    temp_submission = temp_dir / "hermes_submission.json"
    temp_debug = temp_dir / "hermes_debug.json"

    temp_dir.mkdir(parents=True, exist_ok=True)
    status: dict[str, Any] = {
        "dataset": str(dataset_dir),
        "output": str(final_submission),
        "debug": str(final_debug),
    }

    if not args.skip_probe:
        status["probe"] = run_probe()

    generate(
        dataset_dir,
        temp_submission,
        mode="hermes",
        debug_path=temp_debug,
        progress_callback=print_generation_progress,
    )
    status["schema"] = validate_generated_submission(dataset_dir, temp_submission, temp_debug)

    if args.skip_score:
        status["scoring"] = {"skipped": True, "reason": "--skip-score"}
    elif has_answer_files(dataset_dir):
        status["scoring"] = run_rule_only_scoring(dataset_dir, temp_submission, scoring_dir)
    else:
        status["scoring"] = {"skipped": True, "reason": "answers.json files are not present"}

    copy_checked_outputs(temp_submission, temp_debug, final_submission, final_debug)
    if not args.keep_temp:
        temp_submission.unlink(missing_ok=True)
        temp_debug.unlink(missing_ok=True)

    print(json.dumps(status, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
