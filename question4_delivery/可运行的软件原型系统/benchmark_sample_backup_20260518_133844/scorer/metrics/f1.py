from __future__ import annotations

"""Token-overlap F1 metric used for short free-form answers."""

from collections import Counter

from scorer.metrics.base import tokenize_answer


def f1_score(prediction: str, ground_truth: str) -> dict[str, float]:
    prediction_tokens = tokenize_answer(prediction)
    ground_truth_tokens = tokenize_answer(ground_truth)
    common = Counter(prediction_tokens) & Counter(ground_truth_tokens)
    num_same = sum(common.values())
    if not prediction_tokens and not ground_truth_tokens:
        return {"f1": 1.0, "precision": 1.0, "recall": 1.0}
    if not prediction_tokens or not ground_truth_tokens or num_same == 0:
        return {"f1": 0.0, "precision": 0.0, "recall": 0.0}
    precision = num_same / len(prediction_tokens)
    recall = num_same / len(ground_truth_tokens)
    f1 = 2 * precision * recall / (precision + recall)
    return {"f1": f1, "precision": precision, "recall": recall}
