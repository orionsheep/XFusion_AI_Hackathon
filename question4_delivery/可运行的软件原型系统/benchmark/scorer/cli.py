from __future__ import annotations

"""CLI entrypoint for the scorer package."""

import argparse
from pathlib import Path

from scorer.engine import score_submission, score_submission_bundle, score_submissions_directory


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Independent scorer for answer-to-answer evaluation.",
    )
    answer_key_group = parser.add_mutually_exclusive_group(required=True)
    answer_key_group.add_argument(
        "--answers",
        "--answer-key",
        dest="ground_truth",
        help="Path to an answers JSON file or reference directory.",
    )
    answer_key_group.add_argument(
        "--ground-truth",
        dest="ground_truth",
        help="Deprecated alias for --answers.",
    )
    parser.add_argument("--submission", help="Path to submission JSON.")
    parser.add_argument("--submissions-dir", help="Directory containing submission JSON files.")
    parser.add_argument(
        "--output",
        default="../dataset/scoring_results/score_report.json",
        help="Path to the output score report JSON.",
    )
    parser.add_argument(
        "--output-dir",
        default="../dataset/scoring_results",
        help="Directory for batch scoring outputs and leaderboard files.",
    )
    parser.add_argument(
        "--pretty",
        action="store_true",
        help="Write pretty formatted JSON output.",
    )
    parser.add_argument(
        "--enable-judge",
        action="store_true",
        help="Enable LLM judge metrics when those integrations are available.",
    )
    parser.add_argument(
        "--judge-config",
        default="configs/llm_api.yaml",
        help="Path to the judge YAML config used when `--enable-judge` is set.",
    )
    parser.add_argument(
        "--scorer-config",
        default=None,
        help="Optional scorer YAML config for task weights and summary aggregation.",
    )
    return parser


def main() -> int:
    parser = build_parser()
    args = parser.parse_args()
    ground_truth_path = Path(args.ground_truth)

    if bool(args.submission) == bool(args.submissions_dir):
        parser.error("Specify exactly one of `--submission` or `--submissions-dir`.")

    if args.submission:
        # A standard-answer directory means "score one submission across all task bundles".
        if ground_truth_path.is_dir():
            bundle = score_submission_bundle(
                ground_truth_dir=ground_truth_path,
                submission_path=Path(args.submission),
                output_dir=Path(args.output_dir),
                pretty=args.pretty,
                enable_judge=args.enable_judge,
                judge_config_path=Path(args.judge_config),
                scorer_config_path=Path(args.scorer_config) if args.scorer_config else None,
            )
            print(
                "Bundle scoring finished: "
                f"submission_name={bundle['submission_name']}, "
                f"tasks={bundle['total_tasks']}, "
                f"output={Path(args.output_dir) / bundle['submission_name']}, "
                f"summary={bundle['summary_path']}"
            )
        else:
            # A single JSON file means "debug or score one task bundle".
            report = score_submission(
                ground_truth_path=ground_truth_path,
                submission_path=Path(args.submission),
                output_path=Path(args.output),
                pretty=args.pretty,
                enable_judge=args.enable_judge,
                judge_config_path=Path(args.judge_config),
                scorer_config_path=Path(args.scorer_config) if args.scorer_config else None,
            )

            print(
                "Scoring finished: "
                f"total={report['total_queries']}, "
                f"answered={report['answered_queries']}, "
                f"issues={report['validation_issue_count']}"
            )
    else:
        # Batch mode is kept for compatibility, but is not the primary workflow.
        leaderboard = score_submissions_directory(
            ground_truth_path=ground_truth_path,
            submissions_dir=Path(args.submissions_dir),
            output_dir=Path(args.output_dir),
            pretty=args.pretty,
            enable_judge=args.enable_judge,
            judge_config_path=Path(args.judge_config),
            scorer_config_path=Path(args.scorer_config) if args.scorer_config else None,
        )
        print(
            "Batch scoring finished: "
            f"submissions={leaderboard['total_submissions']}, "
            f"leaderboard={Path(args.output_dir) / 'leaderboard.json'}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
