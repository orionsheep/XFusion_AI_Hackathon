from __future__ import annotations

"""Cross-platform one-command runner for bundle scoring."""

import argparse
import json
import os
import subprocess
import sys
import time
from pathlib import Path


REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))


PRESETS: dict[str, dict[str, str]] = {
    "benchmark": {
        "answer_key": "../dataset/reference",
        "submission": "../dataset/submission/example/submission.json",
        "submissions_root": "../dataset/submission",
    },
}

LEADERBOARD_TASK_TYPES: list[str] = [
    "Accurate_Retrieval",
    "Conflict_Resolution",
    "Long_Range_Understanding",
    "Test_Time_Learning",
]


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Run MemoryAgent scorer with sensible cross-platform defaults.",
    )
    parser.add_argument(
        "preset",
        nargs="?",
        default="benchmark",
        choices=sorted(PRESETS),
        help="Scoring preset. Defaults to the provided benchmark data package.",
    )
    parser.add_argument(
        "--answers",
        "--answer-key",
        dest="answer_key",
        default=None,
        help="Directory with answers.json files, or a single answer JSON path.",
    )
    parser.add_argument(
        "--ground-truth",
        default=None,
        help=argparse.SUPPRESS,
    )
    parser.add_argument(
        "--submission",
        default=None,
        help="Submission JSON path.",
    )
    parser.add_argument(
        "--team",
        default=None,
        help="Submission directory name under the submissions root, e.g. example.",
    )
    parser.add_argument(
        "--submissions-dir",
        default=None,
        help="Directory containing many team submission folders.",
    )
    parser.add_argument(
        "--submission-glob",
        default="*/submission.json",
        help="Glob used with --submissions-dir. Defaults to */submission.json.",
    )
    parser.add_argument(
        "--output-dir",
        default=None,
        help="Directory for score reports. Defaults to ../dataset/scoring_results.",
    )
    parser.add_argument(
        "--scorer-config",
        default="configs/scorer.example.yaml",
        help="Scorer YAML config with task and metric weights.",
    )
    parser.add_argument(
        "--judge-config",
        default="configs/llm_api.yaml",
        help="LLM judge YAML config.",
    )
    parser.add_argument(
        "--no-llm-judge",
        dest="no_llm_judge",
        action="store_true",
        help="Disable LLM Judge and run rule-only scoring.",
    )
    parser.add_argument(
        "--no-judge",
        dest="no_llm_judge",
        action="store_true",
        help=argparse.SUPPRESS,
    )
    parser.add_argument(
        "--compact",
        action="store_true",
        help="Write compact JSON instead of pretty JSON.",
    )
    parser.add_argument(
        "--progress-interval",
        type=int,
        default=10,
        help="Seconds between progress heartbeat messages while a team is scoring.",
    )
    return parser


def _validate_judge_config(judge_config_path: Path) -> None:
    from scorer.config.judge_config import load_judge_config

    judge_config = load_judge_config(judge_config_path)
    if not judge_config.enabled:
        raise SystemExit(
            f"LLM Judge is enabled by this runner, but `{judge_config_path}` has `enabled: false`.\n"
            "Set `enabled: true`, or run with `--no-llm-judge` for rule-only scoring."
        )

    if judge_config.api_key:
        return

    if not os.getenv(judge_config.api_key_env):
        raise SystemExit(
            "LLM Judge is enabled by default, but the API key is not configured.\n"
            f"Set environment variable `{judge_config.api_key_env}` or fill `auth.api_key` in "
            f"`{judge_config_path}`.\n"
            "PowerShell:  $env:LLM_API_KEY=\"your_key\"\n"
            "cmd.exe:     set LLM_API_KEY=your_key\n"
            "Linux/macOS: export LLM_API_KEY=\"your_key\"\n"
        )


def _iter_answer_key_files(answer_key: str) -> list[Path]:
    answer_key_path = REPO_ROOT / answer_key
    if answer_key_path.is_file():
        return [answer_key_path]
    for filename in ("answers.json", "standard_answers.json", "answer_key.json"):
        preferred = sorted(answer_key_path.glob(f"**/{filename}"))
        if preferred:
            return preferred
    return sorted(path for path in answer_key_path.glob("**/*.json") if path.is_file())


def _estimate_judge_calls(answer_key: str, scorer_config_path: Path | None = None) -> int:
    from scorer.config.metric_registry import resolve_metrics
    from scorer.config.scorer_config import load_scorer_config

    scorer_config = load_scorer_config(scorer_config_path)
    judge_calls = 0
    for answer_path in _iter_answer_key_files(answer_key):
        payload = json.loads(answer_path.read_text(encoding="utf-8"))
        if not isinstance(payload, dict):
            continue
        for item in payload.get("qa_pairs", []):
            if not isinstance(item, dict):
                continue
            task_type = str(item.get("task_type") or payload.get("task_type") or "")
            sub_dataset = str(item.get("metric_group") or item.get("sub_dataset") or "default")
            metrics = resolve_metrics(
                task_type=task_type,
                sub_dataset=sub_dataset,
                enable_judge=True,
                judge_metric_registry=scorer_config.judge_metric_registry,
            )
            if any(metric.startswith("llm_judge_") for metric in metrics):
                judge_calls += 1
    return judge_calls


def _build_cli_command(args: argparse.Namespace, answer_key: str, submission: str) -> list[str]:
    command = [
        sys.executable,
        "-m",
        "scorer.cli",
        "--answers",
        answer_key,
        "--submission",
        submission,
        "--output-dir",
        args.output_dir,
        "--scorer-config",
        args.scorer_config,
    ]
    if not args.compact:
        command.append("--pretty")
    if not args.no_llm_judge:
        command.extend(["--enable-judge", "--judge-config", args.judge_config])
    return command


def _resolve_submission_output_name(submission_path: Path) -> str:
    if submission_path.name == "submission.json" and submission_path.parent.name:
        return submission_path.parent.name
    return submission_path.stem


def _format_elapsed(seconds: float) -> str:
    total_seconds = int(seconds)
    minutes, remaining_seconds = divmod(total_seconds, 60)
    hours, minutes = divmod(minutes, 60)
    if hours:
        return f"{hours}h{minutes:02d}m{remaining_seconds:02d}s"
    if minutes:
        return f"{minutes}m{remaining_seconds:02d}s"
    return f"{remaining_seconds}s"


def _run_with_progress(
    command: list[str],
    label: str,
    progress_interval: int,
) -> int:
    start_time = time.monotonic()
    print(f"[start] {label}", flush=True)
    print("Running:", " ".join(command), flush=True)
    process = subprocess.Popen(command, cwd=REPO_ROOT)

    interval = max(progress_interval, 1)
    while True:
        return_code = process.poll()
        elapsed = time.monotonic() - start_time
        if return_code is not None:
            status = "done" if return_code == 0 else f"failed:{return_code}"
            print(f"[{status}] {label} elapsed={_format_elapsed(elapsed)}", flush=True)
            return return_code
        print(f"[progress] {label} elapsed={_format_elapsed(elapsed)}", flush=True)
        time.sleep(interval)


def _write_leaderboard(output_dir: Path, summary_paths: list[Path]) -> None:
    entries: list[dict[str, object]] = []
    for summary_path in summary_paths:
        if not summary_path.exists():
            continue
        summary = json.loads(summary_path.read_text(encoding="utf-8"))
        task_overview = summary.get("task_overview", {})
        if not isinstance(task_overview, dict):
            task_overview = {}
        task_scores = {
            task_type: (
                task_overview.get(task_type)
                if task_type in task_overview
                else summary.get("task_scores", {})
                .get(task_type, {})
                .get("task_score")
            )
            for task_type in LEADERBOARD_TASK_TYPES
        }
        sort_score = 0.0
        task_weights = summary.get("task_weights", {})
        if isinstance(task_weights, dict):
            sort_score = sum(
                float(task_scores[task_type] or 0.0) * float(task_weights.get(task_type, 0.0))
                for task_type in LEADERBOARD_TASK_TYPES
            )
        entries.append(
            {
                "submission_name": summary.get("submission_name", "unknown_submission"),
                "task_overview": task_scores,
                "task_scores": task_scores,
                "total_queries": summary.get("total_queries", 0),
                "answered_queries": summary.get("answered_queries", 0),
                "missing_queries": summary.get("missing_queries", 0),
                "validation_issue_count": summary.get("validation_issue_count", 0),
                "summary_path": summary_path.as_posix(),
                "_sort_score": sort_score,
            }
        )

    entries.sort(
        key=lambda item: (
            float(item["_sort_score"]),
            -int(item["validation_issue_count"]),
            str(item["submission_name"]),
        ),
        reverse=True,
    )
    for index, entry in enumerate(entries, start=1):
        entry["rank"] = index
        entry.pop("_sort_score", None)

    output_dir.mkdir(parents=True, exist_ok=True)
    leaderboard_json = output_dir / "leaderboard.json"
    leaderboard_json.write_text(
        json.dumps({"leaderboard": entries, "total_teams": len(entries)}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    lines = [
        "rank | submission_name | accurate_retrieval | conflict_resolution | "
        "long_range_understanding | test_time_learning | missing | issues | summary_path"
    ]
    for entry in entries:
        task_values = [
            "-"
            if entry["task_overview"][task_type] is None
            else f"{float(entry['task_overview'][task_type]):.4f}"
            for task_type in LEADERBOARD_TASK_TYPES
        ]
        lines.append(
            " | ".join(
                [
                    str(entry["rank"]),
                    str(entry["submission_name"]),
                    *task_values,
                    str(entry["missing_queries"]),
                    str(entry["validation_issue_count"]),
                    str(entry["summary_path"]),
                ]
            )
        )
    (output_dir / "leaderboard.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")


def _resolve_inputs(args: argparse.Namespace) -> tuple[str, list[str]]:
    preset = PRESETS[args.preset]
    answer_key = args.answer_key or args.ground_truth or preset["answer_key"]

    if args.submissions_dir:
        submissions_root = REPO_ROOT / args.submissions_dir
        submissions = sorted(
            path.as_posix()
            for path in submissions_root.glob(args.submission_glob)
            if path.is_file() and "template" not in path.parts
        )
        if not submissions:
            raise SystemExit(
                f"No submissions matched `{args.submission_glob}` under `{submissions_root}`."
            )
        return answer_key, submissions

    if args.submission:
        return answer_key, [args.submission]

    if args.team:
        return answer_key, [f"{preset['submissions_root']}/{args.team}/submission.json"]

    return answer_key, [preset["submission"]]


def main() -> int:
    args = build_parser().parse_args()
    if args.output_dir is None:
        args.output_dir = "../dataset/scoring_results"
    judge_enabled = not args.no_llm_judge

    if judge_enabled:
        _validate_judge_config(REPO_ROOT / args.judge_config)

    answer_key, submissions = _resolve_inputs(args)
    summary_paths: list[Path] = []

    if judge_enabled:
        from scorer.config.judge_config import load_judge_config

        judge_config = load_judge_config(REPO_ROOT / args.judge_config)
        judge_calls = _estimate_judge_calls(answer_key, REPO_ROOT / args.scorer_config)
        print(
            "[judge] "
            f"enabled=true estimated_calls_per_submission={judge_calls} "
            f"concurrency={max(judge_config.concurrency, 1)} "
            f"cache_dir={judge_config.cache_dir}",
            flush=True,
        )

    total_submissions = len(submissions)
    for index, submission in enumerate(submissions, start=1):
        result_dir_name = _resolve_submission_output_name(REPO_ROOT / submission)
        label = f"submission {index}/{total_submissions}: {result_dir_name}"
        command = _build_cli_command(args, answer_key=answer_key, submission=submission)
        return_code = _run_with_progress(
            command,
            label=label,
            progress_interval=args.progress_interval,
        )
        if return_code != 0:
            return return_code
        summary_paths.append(REPO_ROOT / args.output_dir / result_dir_name / "summary.json")

    if args.submissions_dir or len(summary_paths) > 1:
        _write_leaderboard(REPO_ROOT / args.output_dir, summary_paths)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
