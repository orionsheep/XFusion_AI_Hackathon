from __future__ import annotations

"""Exact-match style metrics for short-answer tasks."""

from scorer.metrics.base import normalize_answer


def exact_match_score(prediction: str, ground_truth: str) -> float:
    return float(normalize_answer(prediction) == normalize_answer(ground_truth))


def substring_exact_match_score(prediction: str, ground_truth: str) -> float:
    # This is useful when a system returns the correct answer plus extra prose.
    normalized_prediction = normalize_answer(prediction)
    normalized_ground_truth = normalize_answer(ground_truth)
    if not normalized_prediction or not normalized_ground_truth:
        return 0.0
    return float(normalized_ground_truth in normalized_prediction)
