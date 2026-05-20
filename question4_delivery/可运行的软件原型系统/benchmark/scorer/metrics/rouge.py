from __future__ import annotations

"""Minimal ROUGE-L implementation without external dependencies."""

from scorer.metrics.base import tokenize_answer


def _lcs_length(left: list[str], right: list[str]) -> int:
    if not left or not right:
        return 0

    previous = [0] * (len(right) + 1)
    for left_token in left:
        current = [0]
        for index, right_token in enumerate(right, start=1):
            if left_token == right_token:
                current.append(previous[index - 1] + 1)
            else:
                current.append(max(previous[index], current[-1]))
        previous = current
    return previous[-1]


def rouge_l_scores(prediction: str, reference: str) -> dict[str, float]:
    prediction_tokens = tokenize_answer(prediction)
    reference_tokens = tokenize_answer(reference)

    if not prediction_tokens and not reference_tokens:
        return {"rougeL_f1": 1.0, "rougeL_precision": 1.0, "rougeL_recall": 1.0}
    if not prediction_tokens or not reference_tokens:
        return {"rougeL_f1": 0.0, "rougeL_precision": 0.0, "rougeL_recall": 0.0}

    lcs = _lcs_length(prediction_tokens, reference_tokens)
    precision = lcs / len(prediction_tokens)
    recall = lcs / len(reference_tokens)
    if precision + recall == 0:
        f1 = 0.0
    else:
        f1 = 2 * precision * recall / (precision + recall)

    return {
        "rougeL_f1": f1,
        "rougeL_precision": precision,
        "rougeL_recall": recall,
    }
