from __future__ import annotations

"""Lightweight fact-overlap metric for summary-style tasks."""

from scorer.metrics.base import normalize_text_for_scoring, tokenize_answer


def _is_cjk_character(char: str) -> bool:
    codepoint = ord(char)
    return (
        0x4E00 <= codepoint <= 0x9FFF
        or 0x3400 <= codepoint <= 0x4DBF
        or 0x20000 <= codepoint <= 0x2A6DF
        or 0x2A700 <= codepoint <= 0x2B73F
        or 0x2B740 <= codepoint <= 0x2B81F
        or 0x2B820 <= codepoint <= 0x2CEAF
        or 0xF900 <= codepoint <= 0xFAFF
    )


def extract_fact_candidates(text: str) -> set[str]:
    normalized = normalize_text_for_scoring(text)
    tokens = tokenize_answer(text)
    facts: set[str] = set()

    # Extract lightweight factual anchors such as numbers, entities, and
    # short CJK n-grams without depending on a heavy NLP pipeline.
    for token in tokens:
        if not token:
            continue
        if any(character.isdigit() for character in token):
            facts.add(token)
            continue
        if len(token) >= 2 and not any(_is_cjk_character(character) for character in token):
            facts.add(token)

    cjk_buffer: list[str] = []

    def flush_buffer() -> None:
        if len(cjk_buffer) < 2:
            cjk_buffer.clear()
            return
        for size in (2, 3, 4):
            if len(cjk_buffer) < size:
                continue
            for index in range(len(cjk_buffer) - size + 1):
                facts.add("".join(cjk_buffer[index : index + size]))
        cjk_buffer.clear()

    for token in tokens:
        if len(token) == 1 and _is_cjk_character(token):
            cjk_buffer.append(token)
        else:
            flush_buffer()
    flush_buffer()

    for suffix in ("元", "美元", "g", "cm", "min"):
        marker = suffix
        start = 0
        while True:
            position = normalized.find(marker, start)
            if position <= 0:
                break
            left = position - 1
            while left >= 0 and (normalized[left].isdigit() or normalized[left] == "."):
                left -= 1
            candidate = normalized[left + 1 : position + len(marker)]
            if candidate and any(character.isdigit() for character in candidate):
                facts.add(candidate)
            start = position + len(marker)

    return facts


def summary_fact_consistency_score(prediction: str, reference: str) -> dict[str, float]:
    prediction_facts = extract_fact_candidates(prediction)
    reference_facts = extract_fact_candidates(reference)

    if not prediction_facts and not reference_facts:
        return {
            "summary_fact_precision": 1.0,
            "summary_fact_recall": 1.0,
            "summary_fact_f1": 1.0,
        }

    if not prediction_facts or not reference_facts:
        return {
            "summary_fact_precision": 0.0,
            "summary_fact_recall": 0.0,
            "summary_fact_f1": 0.0,
        }

    overlap = prediction_facts & reference_facts
    precision = len(overlap) / len(prediction_facts)
    recall = len(overlap) / len(reference_facts)
    if precision + recall == 0:
        f1 = 0.0
    else:
        f1 = 2 * precision * recall / (precision + recall)

    return {
        "summary_fact_precision": precision,
        "summary_fact_recall": recall,
        "summary_fact_f1": f1,
    }
