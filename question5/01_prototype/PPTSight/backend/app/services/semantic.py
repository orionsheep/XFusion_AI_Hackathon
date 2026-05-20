from __future__ import annotations

from functools import lru_cache
import re


SYNONYM_GROUPS = [
    ("运维", "维护", "运营维护", "智能维护"),
    ("精度", "准确率", "准确度", "正确率"),
    ("成本", "费用", "价格", "OPEX", "CAPEX"),
    ("规模", "市场规模", "容量", "体量"),
    ("增长", "提升", "提高", "增加"),
    ("降低", "下降", "减少"),
    ("芯片", "处理器", "超级芯片", "SoC"),
    ("表征", "监测", "检测", "测量"),
]

CANONICAL = {
    term.lower(): group[0].lower()
    for group in SYNONYM_GROUPS
    for term in group
}


def semantic_score(query: str, text: str) -> float:
    query_terms = _semantic_terms(query)
    text_terms = _semantic_terms(text)
    if not query_terms or not text_terms:
        return 0.0
    overlap = query_terms & text_terms
    if not overlap:
        return 0.0
    coverage = len(overlap) / max(len(query_terms), 1)
    return round(10.0 * coverage + 2.0 * len(overlap), 4)


def semantic_expansions(value: str) -> list[str]:
    normalized = value.lower()
    expansions: list[str] = []
    seen: set[str] = set()
    for group in SYNONYM_GROUPS:
        if not any(term.lower() in normalized for term in group):
            continue
        for term in group:
            key = term.lower()
            if key in seen:
                continue
            seen.add(key)
            expansions.append(term)
    return expansions


@lru_cache(maxsize=32768)
def _semantic_terms(value: str) -> frozenset[str]:
    normalized = value.lower()
    terms: set[str] = set()
    for raw, canonical in CANONICAL.items():
        if raw in normalized:
            terms.add(canonical)

    terms.update(re.findall(r"[a-z][a-z0-9_\-/]+|\d+(?:\.\d+)?%?", normalized))
    return frozenset(term for term in terms if len(term) >= 2)
