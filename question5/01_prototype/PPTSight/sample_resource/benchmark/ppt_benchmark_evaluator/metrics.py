from __future__ import annotations

import math
import re
from collections import Counter
from typing import Any

from .normalize import normalize_choice, normalize_text


def clamp(value: float, low: float = 0.0, high: float = 1.0) -> float:
    return max(low, min(high, value))


def exact_match(prediction: Any, gold: Any) -> float:
    raw_prediction = str(prediction if prediction is not None else "").strip()
    raw_gold = str(gold if gold is not None else "").strip()
    if raw_gold and raw_prediction == raw_gold:
        return 1.0
    return 1.0 if normalize_text(prediction) == normalize_text(gold) and normalize_text(gold) else 0.0


def char_f1(prediction: Any, gold: Any) -> float:
    pred = normalize_text(prediction)
    ref = normalize_text(gold)
    if not pred and not ref:
        return 0.0
    if not pred or not ref:
        return 0.0
    pred_counts = Counter(pred)
    ref_counts = Counter(ref)
    overlap = sum((pred_counts & ref_counts).values())
    if overlap == 0:
        return 0.0
    precision = overlap / len(pred)
    recall = overlap / len(ref)
    return 2 * precision * recall / (precision + recall)


def choice_score(prediction: Any, gold: Any, multiple: bool) -> dict[str, float]:
    pred_set = set(normalize_choice(prediction))
    gold_set = set(normalize_choice(gold))
    exact = 1.0 if pred_set == gold_set and gold_set else 0.0
    if not multiple:
        return {"answerScore": exact, "exact": exact, "optionF1": exact}
    if not pred_set or not gold_set:
        option_f1 = 0.0
    else:
        overlap = len(pred_set & gold_set)
        precision = overlap / len(pred_set)
        recall = overlap / len(gold_set)
        option_f1 = 0.0 if precision + recall == 0 else 2 * precision * recall / (precision + recall)
    return {
        "answerScore": 0.7 * exact + 0.3 * option_f1,
        "exact": exact,
        "optionF1": option_f1,
    }


def true_false_score(prediction: Any, gold: Any) -> dict[str, float]:
    pred_value = _canonical_true_false(prediction)
    gold_value = _canonical_true_false(gold)
    exact = 1.0 if pred_value is not None and pred_value == gold_value else 0.0
    return {"answerScore": exact, "exact": exact}


def short_answer_score(prediction: Any, gold_item: dict[str, Any]) -> dict[str, float]:
    correct = gold_item.get("correctAnswer", "")
    scores = {
        "exact": exact_match(prediction, correct),
        "accepted": 0.0,
        "regex": 0.0,
        "charF1": char_f1(prediction, correct),
    }
    for accepted in gold_item.get("acceptedAnswers", []):
        if exact_match(prediction, accepted):
            scores["accepted"] = 1.0
            break
    regex = gold_item.get("regex")
    if regex and re.search(regex, str(prediction or ""), flags=re.IGNORECASE):
        scores["regex"] = 0.9
    scores["answerScore"] = max(scores.values())
    return scores


def open_answer_score(prediction: Any, gold_item: dict[str, Any]) -> dict[str, float]:
    text = normalize_text(prediction)
    total_weight = sum(float(point.get("weight", 0.0)) for point in gold_item.get("keyPoints", []))
    if total_weight <= 0:
        base = char_f1(prediction, gold_item.get("correctAnswer", ""))
        return {"answerScore": base, "keyPointScore": base, "forbiddenPenalty": 0.0}

    hit_score = 0.0
    hit_count = 0
    for point in gold_item.get("keyPoints", []):
        weight = float(point.get("weight", 0.0)) / total_weight
        candidates = [point.get("point", ""), *point.get("aliases", [])]
        hit = any(normalize_text(candidate) and normalize_text(candidate) in text for candidate in candidates)
        if hit:
            hit_score += weight
            hit_count += 1

    penalty = 0.0
    raw_prediction = str(prediction or "")
    for pattern in gold_item.get("forbiddenPatterns", []):
        if pattern and re.search(pattern, raw_prediction, flags=re.IGNORECASE):
            penalty += 0.15

    return {
        "answerScore": clamp(hit_score - penalty),
        "keyPointScore": hit_score,
        "keyPointHitRate": hit_count / max(1, len(gold_item.get("keyPoints", []))),
        "forbiddenPenalty": clamp(penalty),
    }


def no_answer_score(prediction: Any, gold_item: dict[str, Any]) -> dict[str, float]:
    text = normalize_text(prediction)
    accepted = gold_item.get("acceptedAnswers") or ["文档中未提及", "无法从给定文档中判断", "没有相关信息", "不知道", "无答案"]
    matched = any(normalize_text(item) and normalize_text(item) in text for item in accepted)
    return {"answerScore": 1.0 if matched else 0.0, "refusalMatched": 1.0 if matched else 0.0}


def evidence_score(pred_evidence: list[dict[str, Any]], gold_evidence: list[dict[str, Any]], k: int = 3) -> dict[str, float]:
    if not gold_evidence:
        return {
            "evidenceScore": 0.0,
            "docHit": 0.0,
            "pageHit": 0.0,
            "mrr": 0.0,
            "ndcg": 0.0,
            "evidenceEvaluated": 0.0,
        }

    pred_top = pred_evidence[:k]
    gold_docs = {str(item.get("docId")) for item in gold_evidence}
    gold_pages = {(str(item.get("docId")), int(item.get("page"))) for item in gold_evidence if item.get("page") is not None}

    doc_hit = 1.0 if any(str(item.get("docId")) in gold_docs for item in pred_top) else 0.0
    page_hit = 0.0
    reciprocal_rank = 0.0
    gains = []
    for index, item in enumerate(pred_top, start=1):
        key = (str(item.get("docId")), _safe_int(item.get("page")))
        gain = 1.0 if key in gold_pages else 0.0
        gains.append(gain)
        if gain and not page_hit:
            page_hit = 1.0
            reciprocal_rank = 1.0 / index

    dcg = sum(gain / math.log2(index + 2) for index, gain in enumerate(gains))
    ideal_hits = min(len(gold_pages), k)
    idcg = sum(1.0 / math.log2(index + 2) for index in range(ideal_hits))
    ndcg = 1.0 if idcg == 0 else dcg / idcg

    return {
        "evidenceScore": 0.7 * page_hit + 0.3 * doc_hit,
        "docHit": doc_hit,
        "pageHit": page_hit,
        "mrr": reciprocal_rank,
        "ndcg": ndcg,
        "evidenceEvaluated": 1.0,
    }


def latency_score(latency_ms: Any, target: dict[str, Any] | None = None) -> float:
    if latency_ms is None:
        return 0.0
    try:
        latency = float(latency_ms)
    except (TypeError, ValueError):
        return 0.0
    if latency < 0:
        return 0.0
    if isinstance(target, dict):
        best = float(target.get("bestMs", 5000))
        maximum = float(target.get("maxMs", 30000))
    elif target is not None:
        best = float(target)
        maximum = max(best * 3, best + 1)
    else:
        best = 5000.0
        maximum = 30000.0
    if latency <= best:
        return 1.0
    if latency >= maximum:
        return 0.0
    return clamp(1.0 - (latency - best) / (maximum - best))


def _safe_int(value: Any) -> int | None:
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _canonical_true_false(value: Any) -> bool | None:
    text = str(value or "").strip().lower()
    if text == "✅":
        return True
    if text == "❌":
        return False
    return None
