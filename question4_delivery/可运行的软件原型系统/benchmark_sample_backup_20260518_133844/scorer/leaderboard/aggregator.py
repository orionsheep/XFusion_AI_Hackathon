from __future__ import annotations

"""Helpers for aggregating per-query metrics into reports and leaderboards."""

from typing import Any

from scorer.config.metric_registry import LEADERBOARD_WEIGHTS
from scorer.config.metric_registry import normalize_sub_dataset
from scorer.config.scorer_config import DEFAULT_METRIC_GROUP_WEIGHTS, DEFAULT_METRIC_WEIGHTS

TASK_DISPLAY_ORDER: tuple[str, ...] = (
    "Accurate_Retrieval",
    "Conflict_Resolution",
    "Long_Range_Understanding",
    "Test_Time_Learning",
)


def _round_score(value: float) -> float:
    return round(value, 4)


def aggregate_metrics(per_query_results: list[dict[str, Any]]) -> dict[str, float]:
    aggregates: dict[str, list[float]] = {}
    for item in per_query_results:
        metrics = item.get("metrics", {})
        if not isinstance(metrics, dict):
            continue
        for key, value in metrics.items():
            if isinstance(value, (int, float)):
                aggregates.setdefault(key, []).append(float(value))
    return {
        key: _round_score(sum(values) / len(values) * 100)
        for key, values in aggregates.items()
        if values
    }


def _metric_weight_for(
    metric_name: str,
    task_metric_weights: dict[str, float],
) -> float:
    if metric_name in task_metric_weights:
        return task_metric_weights[metric_name]
    positive_weights = [weight for weight in task_metric_weights.values() if weight > 0]
    if positive_weights:
        return sum(positive_weights) / len(positive_weights)
    return 1.0


def effective_metric_weights(
    metric_scores: dict[str, Any],
    task_metric_weights: dict[str, float] | None = None,
) -> dict[str, float]:
    numeric_metric_names = [
        metric_name
        for metric_name, value in metric_scores.items()
        if isinstance(value, (int, float))
    ]
    if not numeric_metric_names:
        return {}
    configured = task_metric_weights or {}
    raw_weights = {
        metric_name: _metric_weight_for(metric_name, configured)
        for metric_name in numeric_metric_names
    }
    return _normalize_weights(raw_weights)


def _compute_weighted_metric_score(
    metric_scores: dict[str, Any],
    task_metric_weights: dict[str, float],
) -> float | None:
    weights = effective_metric_weights(metric_scores, task_metric_weights)
    if not weights:
        return None
    return _round_score(
        sum(float(metric_scores[metric_name]) * weight for metric_name, weight in weights.items())
    )


def _resolve_query_metric_group(query: dict[str, Any], report: dict[str, Any]) -> str:
    metric_group = query.get("metric_group") or query.get("sub_dataset") or report.get("sub_dataset")
    return normalize_sub_dataset(str(metric_group or "default"))


def compute_query_score(
    query: dict[str, Any],
    report: dict[str, Any],
    metric_group_weights: dict[str, dict[str, float]] | None = None,
    metric_weights: dict[str, dict[str, float]] | None = None,
) -> float:
    metrics = query.get("metrics", {})
    if not isinstance(metrics, dict) or not metrics:
        return 0.0
    metric_group = _resolve_query_metric_group(query, report)
    configured_group_weights = metric_group_weights or DEFAULT_METRIC_GROUP_WEIGHTS
    weights = configured_group_weights.get(metric_group)
    if weights is None:
        task_type = str(report.get("task_type", "unknown"))
        weights = (metric_weights or DEFAULT_METRIC_WEIGHTS).get(task_type, {})
    score = _compute_weighted_metric_score(metrics, weights)
    return 0.0 if score is None else _round_score(score * 100)


def compute_query_based_report_score(
    report: dict[str, Any],
    metric_group_weights: dict[str, dict[str, float]] | None = None,
    metric_weights: dict[str, dict[str, float]] | None = None,
) -> float | None:
    queries = report.get("query_scores", [])
    if not isinstance(queries, list) or not queries:
        return None
    scores = [
        compute_query_score(
            query=query,
            report=report,
            metric_group_weights=metric_group_weights,
            metric_weights=metric_weights,
        )
        for query in queries
        if isinstance(query, dict)
    ]
    if not scores:
        return None
    return _round_score(sum(scores) / len(scores))


def compute_report_score(
    report: dict[str, Any],
    metric_weights: dict[str, dict[str, float]] | None = None,
    metric_group_weights: dict[str, dict[str, float]] | None = None,
) -> float:
    query_score = compute_query_based_report_score(
        report,
        metric_group_weights=metric_group_weights,
        metric_weights=metric_weights,
    )
    if query_score is not None:
        return query_score

    # Keep backward compatibility with older report snapshots that still used
    # the `aggregated` field name.
    aggregated = report.get("metric_scores", report.get("aggregated", {}))
    if not isinstance(aggregated, dict) or not aggregated:
        return 0.0
    task_type = str(report.get("task_type", "unknown"))
    configured_metric_weights = (metric_weights or DEFAULT_METRIC_WEIGHTS).get(task_type, {})
    score = _compute_weighted_metric_score(aggregated, configured_metric_weights)
    if score is None:
        return 0.0
    return score


def _normalize_weights(task_weights: dict[str, float]) -> dict[str, float]:
    total = sum(weight for weight in task_weights.values() if weight > 0)
    if total <= 0:
        return dict(task_weights)
    return {
        task_type: weight / total
        for task_type, weight in task_weights.items()
    }


def compute_weighted_overall_score(
    task_scores: dict[str, float],
    task_weights: dict[str, float] | None = None,
) -> float:
    weights = _normalize_weights(task_weights or LEADERBOARD_WEIGHTS)
    weighted_sum = 0.0
    used_weight_sum = 0.0
    for task_type, task_score in task_scores.items():
        weight = weights.get(task_type, 1.0)
        if weight <= 0:
            continue
        weighted_sum += task_score * weight
        used_weight_sum += weight
    if used_weight_sum <= 0:
        return 0.0
    return _round_score(weighted_sum / used_weight_sum)


def build_team_summary(
    reports: list[dict[str, Any]],
    report_paths: list[str],
    task_weights: dict[str, float] | None = None,
    metric_weights: dict[str, dict[str, float]] | None = None,
    metric_group_weights: dict[str, dict[str, float]] | None = None,
) -> dict[str, Any]:
    weights = _normalize_weights(task_weights or LEADERBOARD_WEIGHTS)
    configured_metric_weights = metric_weights or DEFAULT_METRIC_WEIGHTS
    configured_metric_group_weights = metric_group_weights or DEFAULT_METRIC_GROUP_WEIGHTS
    submission_name = reports[0].get("submission_name", "unknown_submission") if reports else "unknown_submission"
    task_scores: dict[str, float] = {}
    task_summaries: dict[str, dict[str, Any]] = {}

    for report, report_path in zip(reports, report_paths, strict=False):
        task_type = str(report.get("task_type", "unknown"))
        metric_scores = report.get("metric_scores", {})
        if not isinstance(metric_scores, dict):
            metric_scores = {}
        task_metric_weights = effective_metric_weights(
            metric_scores,
            configured_metric_weights.get(task_type, {}),
        )
        query_scores = report.get("query_scores", [])
        if isinstance(query_scores, list):
            for query in query_scores:
                if isinstance(query, dict):
                    query["score"] = compute_query_score(
                        query=query,
                        report=report,
                        metric_group_weights=configured_metric_group_weights,
                        metric_weights=configured_metric_weights,
                    )
        task_score = compute_report_score(
            report,
            metric_weights=configured_metric_weights,
            metric_group_weights=configured_metric_group_weights,
        )
        weight = weights.get(task_type, 1.0)
        rule_metric_scores = {
            metric_name: value
            for metric_name, value in metric_scores.items()
            if isinstance(value, (int, float)) and not metric_name.startswith("llm_judge_")
        }
        judge_metric_scores = {
            metric_name: value
            for metric_name, value in metric_scores.items()
            if isinstance(value, (int, float)) and metric_name.startswith("llm_judge_")
        }
        task_scores[task_type] = task_score
        task_summaries[task_type] = {
            "task_score": task_score,
            "weight": weight,
            "weighted_score": _round_score(task_score * weight),
            "rule_score": _compute_weighted_metric_score(
                rule_metric_scores,
                configured_metric_weights.get(task_type, {}),
            ),
            "judge_score": _compute_weighted_metric_score(
                judge_metric_scores,
                configured_metric_weights.get(task_type, {}),
            ),
            "judge_weight": _round_score(
                sum(
                    task_metric_weights.get(metric_name, 0.0)
                    for metric_name in judge_metric_scores
                )
            ),
            "metric_scores": metric_scores,
            "metric_weights": {
                metric_name: _round_score(metric_weight)
                for metric_name, metric_weight in task_metric_weights.items()
            },
            "applied_metrics": report.get("applied_metrics", []),
            "total_queries": report.get("total_queries", 0),
            "answered_queries": report.get("answered_queries", 0),
            "missing_queries": report.get("missing_queries", 0),
            "validation_issue_count": report.get("validation_issue_count", 0),
            "report_path": report_path,
        }

    ordered_task_overview: dict[str, float] = {}
    for task_type in TASK_DISPLAY_ORDER:
        if task_type in task_scores:
            ordered_task_overview[task_type] = task_scores[task_type]
    for task_type, task_score in task_scores.items():
        if task_type not in ordered_task_overview:
            ordered_task_overview[task_type] = task_score

    return {
        "submission_name": submission_name,
        "team_id": submission_name,
        "score_scale": "0-100",
        "task_overview": ordered_task_overview,
        "task_scores": task_summaries,
        "task_weights": weights,
        "total_queries": sum(int(report.get("total_queries", 0)) for report in reports),
        "answered_queries": sum(int(report.get("answered_queries", 0)) for report in reports),
        "missing_queries": sum(int(report.get("missing_queries", 0)) for report in reports),
        "validation_issue_count": sum(
            int(report.get("validation_issue_count", 0))
            for report in reports
        ),
    }


def compute_leaderboard(
    all_reports: list[dict[str, Any]],
    task_weights: dict[str, float] | None = None,
    metric_weights: dict[str, dict[str, float]] | None = None,
    metric_group_weights: dict[str, dict[str, float]] | None = None,
) -> list[dict[str, Any]]:
    weights = _normalize_weights(task_weights or LEADERBOARD_WEIGHTS)
    leaderboard: list[dict[str, Any]] = []
    for report in all_reports:
        task_type = report.get("task_type", "unknown")
        report_score = compute_report_score(
            report,
            metric_weights=metric_weights,
            metric_group_weights=metric_group_weights,
        )
        # Task weights exist for leaderboard-style comparisons, not for the
        # main single-team score report flow.
        weighted_score = _round_score(report_score * weights.get(task_type, 1.0))
        leaderboard.append(
            {
                "submission_name": report.get("submission_name", "unknown_submission"),
                "team_id": report.get("submission_name", "unknown_submission"),
                "task_type": task_type,
                "sub_dataset": report.get("sub_dataset"),
                "score": report_score,
                "weighted_score": weighted_score,
                "validation_issue_count": len(report.get("validation_issues", [])),
            }
        )

    leaderboard.sort(
        # Fewer validation issues should rank ahead when the numeric score ties.
        key=lambda item: (
            item["weighted_score"],
            item["score"],
            -item["validation_issue_count"],
            item["submission_name"],
        ),
        reverse=True,
    )
    for rank, item in enumerate(leaderboard, start=1):
        item["rank"] = rank
    return leaderboard


def generate_leaderboard_summary(leaderboard: list[dict[str, Any]]) -> str:
    if not leaderboard:
        return "No leaderboard entries."

    lines = ["rank | submission_name | task_type | sub_dataset | score | weighted_score | issues"]
    for item in leaderboard:
        lines.append(
            " | ".join(
                [
                    str(item["rank"]),
                    str(item["submission_name"]),
                    str(item["task_type"]),
                    str(item["sub_dataset"]),
                    f"{item['score']:.4f}",
                    f"{item['weighted_score']:.4f}",
                    str(item["validation_issue_count"]),
                ]
            )
        )
    return "\n".join(lines)
