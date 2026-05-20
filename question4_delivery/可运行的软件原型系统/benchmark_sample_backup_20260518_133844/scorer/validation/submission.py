from __future__ import annotations

"""Submission-level validation warnings and errors for score reports."""

from collections import Counter
from typing import Any

from scorer.config.defaults import (
    DEFAULT_DUPLICATE_ANSWER_RATIO_THRESHOLD,
    DEFAULT_MIN_AVERAGE_ANSWER_LENGTH,
)


def _make_issue(severity: str, issue_type: str, message: str, **kwargs: Any) -> dict[str, Any]:
    issue = {
        "severity": severity,
        "type": issue_type,
        "message": message,
    }
    issue.update(kwargs)
    return issue


def collect_submission_issues(
    ground_truth_pairs: list[dict[str, Any]],
    submission_results: list[dict[str, Any]],
    unmatched_submission_ids: list[str],
    matched_submission_count: int | None = None,
) -> list[dict[str, Any]]:
    issues: list[dict[str, Any]] = []
    total_queries = len(ground_truth_pairs)
    seen_qa_pair_ids: list[str] = []
    duplicate_qa_pair_ids: list[str] = []

    for item in submission_results:
        qa_pair_id = item.get("qa_pair_id")
        if isinstance(qa_pair_id, str) and qa_pair_id:
            if qa_pair_id in seen_qa_pair_ids:
                duplicate_qa_pair_ids.append(qa_pair_id)
            else:
                seen_qa_pair_ids.append(qa_pair_id)

    if total_queries:
        effective_match_count = matched_submission_count
        if effective_match_count is None:
            effective_match_count = len(submission_results)
        # Coverage should reflect how many expected questions were actually matched,
        # not just how many raw rows appeared in the submission file.
        missing_count = max(total_queries - effective_match_count, 0)
        if missing_count:
            issues.append(_make_issue(
                "warning",
                "coverage",
                f"Missing {missing_count} queries from submission.",
                missing_ratio=round(missing_count / total_queries, 4),
                missing_count=missing_count,
            ))
    answers = [str(item.get("answer", "")) for item in submission_results]
    non_empty_answers = [answer for answer in answers if answer.strip()]
    if answers:
        average_length = sum(len(answer.strip()) for answer in answers) / len(answers)
        if average_length < DEFAULT_MIN_AVERAGE_ANSWER_LENGTH:
            issues.append(_make_issue(
                "warning",
                "average_answer_length",
                "Average answer length is shorter than the default threshold.",
                average_length=round(average_length, 4),
            ))
    if non_empty_answers:
        most_common_answer, count = Counter(non_empty_answers).most_common(1)[0]
        ratio = count / len(submission_results)
        # Only flag repeated answers when the same content is reused across multiple queries.
        if count > 1 and ratio > DEFAULT_DUPLICATE_ANSWER_RATIO_THRESHOLD:
            issues.append(_make_issue(
                "warning",
                "duplicate_answer_ratio",
                "A single answer appears too frequently in the submission.",
                answer=most_common_answer,
                ratio=round(ratio, 4),
                count=count,
            ))
    empty_count = sum(1 for answer in answers if not answer.strip())
    if empty_count:
        issues.append(_make_issue(
            "warning",
            "empty_answer",
            f"Submission contains {empty_count} empty answers.",
            count=empty_count,
        ))
    if unmatched_submission_ids:
        issues.append(_make_issue(
            "error",
            "unknown_qa_pair_id",
            "Submission contains IDs not present in ground truth.",
            count=len(unmatched_submission_ids),
            ids=unmatched_submission_ids,
        ))
    if duplicate_qa_pair_ids:
        issues.append(_make_issue(
            "error",
            "duplicate_submission_entry",
            "Submission contains repeated qa_pair_id entries.",
            count=len(duplicate_qa_pair_ids),
            ids=duplicate_qa_pair_ids,
        ))
    return issues
