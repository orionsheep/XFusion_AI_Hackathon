from __future__ import annotations

"""Recommendation-list parsing and recall@k helpers."""

import json
import re
from ast import literal_eval

from scorer.metrics.base import normalize_text_for_scoring


def parse_recommendation_items(prediction: str | list[str]) -> list[str]:
    if isinstance(prediction, list):
        raw_items = [str(item) for item in prediction]
    else:
        text = prediction.strip()
        if not text:
            return []
        try:
            parsed = json.loads(text)
        except json.JSONDecodeError:
            try:
                parsed = literal_eval(text)
            except (SyntaxError, ValueError):
                parsed = None

        if isinstance(parsed, list):
            raw_items = [str(item) for item in parsed]
        else:
            # Accept plain text lists so participants do not have to emit JSON.
            raw_items = []
            for line in text.splitlines():
                cleaned = re.sub(r"^\s*(?:[-*•]|\d+\s*[\.\)\-:：])\s*", "", line).strip()
                if not cleaned:
                    continue
                raw_items.extend(part.strip() for part in re.split(r"[;,，；|]", cleaned) if part.strip())
            if not raw_items:
                raw_items = [part.strip() for part in re.split(r"[;,，；|]", text) if part.strip()]

    normalized_items: list[str] = []
    seen: set[str] = set()
    for item in raw_items:
        # Deduplicate after normalization so formatting variants do not create
        # fake extra recommendations.
        normalized = normalize_text_for_scoring(item).strip()
        if not normalized or normalized in seen:
            continue
        seen.add(normalized)
        normalized_items.append(normalized)
    return normalized_items


def recall_at_k(prediction_items: list[str], ground_truth_items: list[str], k: int) -> float:
    if k <= 0 or not ground_truth_items:
        return 0.0
    top_k = prediction_items[:k]
    hits = sum(1 for item in ground_truth_items if item in top_k)
    return hits / len(ground_truth_items)


def recall_at_k_from_prediction(
    prediction: str | list[str],
    ground_truth_items: list[str],
    k: int,
) -> float:
    prediction_items = parse_recommendation_items(prediction)
    normalized_ground_truth = parse_recommendation_items(ground_truth_items)
    return recall_at_k(prediction_items, normalized_ground_truth, k)
