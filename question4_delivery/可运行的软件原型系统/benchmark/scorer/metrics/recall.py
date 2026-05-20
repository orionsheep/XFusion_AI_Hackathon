from __future__ import annotations

"""Recall-style metric for answers composed of multiple required elements."""

from scorer.metrics.base import tokenize_answer


def _contains_token_sequence(tokens: list[str], needle: list[str]) -> bool:
    if not needle or len(needle) > len(tokens):
        return False
    window_size = len(needle)
    return any(
        tokens[index : index + window_size] == needle
        for index in range(len(tokens) - window_size + 1)
    )


def element_recall_score(prediction: str, answer_elements: list[str]) -> dict[str, float]:
    prediction_tokens = tokenize_answer(prediction)
    element_tokens = [
        tokenize_answer(element)
        for element in answer_elements
        if str(element).strip()
    ]
    element_tokens = [tokens for tokens in element_tokens if tokens]

    if not element_tokens:
        return {"element_recall": 0.0, "element_recall_binary": 0.0}

    # Element presence matters more than order, but matching should still use
    # the same normalization contract as the other answer metrics.
    found = sum(
        _contains_token_sequence(prediction_tokens, tokens)
        for tokens in element_tokens
    )
    ratio = found / len(element_tokens)
    return {"element_recall": ratio, "element_recall_binary": float(ratio == 1.0)}
