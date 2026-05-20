from __future__ import annotations

"""Shared normalization, tokenization, and answer parsing helpers."""

import re
import unicodedata
from collections.abc import Callable, Sequence
from typing import Any

_ARTICLE_RE = re.compile(r"\b(a|an|the)\b")
_DIGIT_SEPARATOR_RE = re.compile(r"(?<=\d)[,，](?=\d)")
_ANSWER_PREFIX_RE = re.compile(
    r"^(?:answer|final answer|answer is|答案|最终答案|最后答案|回答|答)\s*[:：-]?\s*",
    re.IGNORECASE,
)
_TIME_PATTERN = re.compile(
    r"(?:(凌晨|早上|上午|中午|下午|晚上))?\s*(\d{1,2})\s*(?:点|:|：)\s*(\d{1,2})?\s*(?:分)?"
)
_DATE_PATTERNS = [
    re.compile(
        r"([0-9零〇一二两三四五六七八九十百千万]{2,4})年"
        r"([0-9零〇一二两三四五六七八九十百千万]{1,3})月"
        r"([0-9零〇一二两三四五六七八九十百千万]{1,3})日?"
    ),
    re.compile(r"(\d{4})[./-](\d{1,2})[./-](\d{1,2})"),
]
_CHINESE_NUMERAL_RE = re.compile(r"(?<![A-Za-z0-9])([零〇一二两三四五六七八九十百千万]+)(?![A-Za-z0-9])")
_SCALED_CURRENCY_PATTERN = re.compile(r"(\d+(?:\.\d+)?)\s*(万|千|百)\s*(元|美元)")
_UNIT_PATTERNS = [
    (re.compile(r"(\d+(?:\.\d+)?)\s*(公斤|千克|kg)\b"), 1000.0, "g"),
    (re.compile(r"(\d+(?:\.\d+)?)\s*(克|g)\b"), 1.0, "g"),
    (re.compile(r"(\d+(?:\.\d+)?)\s*(米|m)\b"), 100.0, "cm"),
    (re.compile(r"(\d+(?:\.\d+)?)\s*(厘米|cm)\b"), 1.0, "cm"),
    (re.compile(r"(\d+(?:\.\d+)?)\s*(小时|h|hr)\b"), 60.0, "min"),
    (re.compile(r"(\d+(?:\.\d+)?)\s*(分钟|min)\b"), 1.0, "min"),
]
_SYNONYM_REPLACEMENTS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\bnike\b"), "耐克"),
    (re.compile(r"\badidas\b"), "阿迪达斯"),
    (re.compile(r"\bai\b"), "人工智能"),
    (re.compile(r"\bllm\b"), "大语言模型"),
    (re.compile(r"北大"), "北京大学"),
    (re.compile(r"清华"), "清华大学"),
]
_CN_DIGIT_MAP = {
    "零": 0,
    "〇": 0,
    "一": 1,
    "二": 2,
    "两": 2,
    "三": 3,
    "四": 4,
    "五": 5,
    "六": 6,
    "七": 7,
    "八": 8,
    "九": 9,
}
_CN_UNIT_MAP = {
    "十": 10,
    "百": 100,
    "千": 1000,
    "万": 10000,
}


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


def _is_punctuation_or_separator(char: str) -> bool:
    category = unicodedata.category(char)
    return category.startswith("P") or category.startswith("Z")


def _contains_chinese_numeral(text: str) -> bool:
    return any(char in _CN_DIGIT_MAP or char in _CN_UNIT_MAP for char in text)


def _chinese_digits_to_arabic(text: str) -> int:
    if not text:
        return 0

    if all(char in _CN_DIGIT_MAP for char in text):
        return int("".join(str(_CN_DIGIT_MAP[char]) for char in text))

    total = 0
    section = 0
    number = 0
    for char in text:
        if char in _CN_DIGIT_MAP:
            number = _CN_DIGIT_MAP[char]
            continue
        if char not in _CN_UNIT_MAP:
            continue

        unit = _CN_UNIT_MAP[char]
        if unit == 10000:
            section = (section + max(number, 1)) * unit
            total += section
            section = 0
            number = 0
            continue

        section += max(number, 1) * unit
        number = 0

    return total + section + number


def _normalize_numeric_fragment(text: str) -> str:
    normalized = unicodedata.normalize("NFKC", text).strip()
    if not normalized:
        return normalized
    if normalized.isdigit():
        return str(int(normalized))
    if _contains_chinese_numeral(normalized):
        return str(_chinese_digits_to_arabic(normalized))
    return normalized


def _normalize_dates(text: str) -> str:
    normalized = text

    def replace_chinese_date(match: re.Match[str]) -> str:
        year = _normalize_numeric_fragment(match.group(1))
        month = _normalize_numeric_fragment(match.group(2))
        day = _normalize_numeric_fragment(match.group(3))
        return f"{year}{month.zfill(2)}{day.zfill(2)}"

    normalized = _DATE_PATTERNS[0].sub(replace_chinese_date, normalized)

    def replace_mixed_date(match: re.Match[str]) -> str:
        year = str(int(match.group(1)))
        month = str(int(match.group(2))).zfill(2)
        day = str(int(match.group(3))).zfill(2)
        return f"{year}{month}{day}"

    normalized = _DATE_PATTERNS[1].sub(replace_mixed_date, normalized)
    return normalized


def _normalize_times(text: str) -> str:
    def replace_time(match: re.Match[str]) -> str:
        period = match.group(1) or ""
        hour = int(match.group(2))
        minute = int(match.group(3) or "0")

        if period in {"下午", "晚上"} and hour < 12:
            hour += 12
        elif period == "中午" and hour < 11:
            hour += 12
        elif period == "凌晨" and hour == 12:
            hour = 0

        return f"{hour:02d}{minute:02d}"

    return _TIME_PATTERN.sub(replace_time, text)


def _normalize_chinese_numerals(text: str) -> str:
    def replace_number(match: re.Match[str]) -> str:
        return _normalize_numeric_fragment(match.group(1))

    return _CHINESE_NUMERAL_RE.sub(replace_number, text)


def _format_numeric_value(value: float) -> str:
    if value.is_integer():
        return str(int(value))
    return f"{value:.6f}".rstrip("0").rstrip(".")


def _normalize_currency_and_units(text: str) -> str:
    normalized = text
    normalized = normalized.replace("人民币", "元").replace("rmb", "元").replace("￥", "元").replace("¥", "元")
    normalized = normalized.replace("美金", "美元").replace("usd", "美元").replace("$", "美元")
    normalized = normalized.replace("块钱", "元").replace("块", "元")

    def replace_scaled_currency(match: re.Match[str]) -> str:
        number = float(match.group(1))
        scale = {"万": 10000.0, "千": 1000.0, "百": 100.0}[match.group(2)]
        unit = match.group(3)
        return f"{_format_numeric_value(number * scale)}{unit}"

    normalized = _SCALED_CURRENCY_PATTERN.sub(replace_scaled_currency, normalized)

    for pattern, factor, unit in _UNIT_PATTERNS:
        normalized = pattern.sub(
            lambda match: f"{_format_numeric_value(float(match.group(1)) * factor)}{unit}",
            normalized,
        )

    return normalized


def _apply_synonym_normalization(text: str) -> str:
    normalized = text
    for pattern, replacement in _SYNONYM_REPLACEMENTS:
        normalized = pattern.sub(replacement, normalized)
    return normalized


def normalize_text_for_scoring(text: str) -> str:
    # Normalize aggressively here so individual metrics can stay simple.
    normalized = unicodedata.normalize("NFKC", text).lower()
    normalized = _DIGIT_SEPARATOR_RE.sub("", normalized)
    normalized = _normalize_dates(normalized)
    normalized = _normalize_chinese_numerals(normalized)
    normalized = _normalize_times(normalized)
    normalized = _normalize_currency_and_units(normalized)
    normalized = _apply_synonym_normalization(normalized)
    normalized = _ARTICLE_RE.sub(" ", normalized)
    return normalized


def tokenize_answer(text: str) -> list[str]:
    normalized = normalize_text_for_scoring(text)

    tokens: list[str] = []
    buffer: list[str] = []

    def flush_buffer() -> None:
        if buffer:
            tokens.append("".join(buffer))
            buffer.clear()

    for char in normalized:
        if _is_cjk_character(char):
            # Treat each CJK character as its own token to avoid relying on
            # external word segmenters in this lightweight scorer.
            flush_buffer()
            tokens.append(char)
            continue
        if char.isalnum():
            buffer.append(char)
            continue
        if _is_punctuation_or_separator(char):
            flush_buffer()
            continue
        flush_buffer()

    flush_buffer()
    return tokens


def normalize_answer(text: str) -> str:
    normalized_tokens = tokenize_answer(text)
    normalized = " ".join(normalized_tokens)
    normalized = re.sub(r"(\d)\s+(元|美元|g|cm|min)\b", r"\1\2", normalized)
    return normalized


def parse_output(prediction: str) -> str:
    cleaned = prediction.strip()
    if not _ANSWER_PREFIX_RE.match(cleaned):
        return cleaned
    # Only strip explicitly marked answer prefixes; ordinary multi-line
    # explanations should remain untouched.
    cleaned = _ANSWER_PREFIX_RE.sub("", cleaned, count=1)
    lines = [line.strip() for line in cleaned.splitlines() if line.strip()]
    return lines[0] if lines else ""


def metric_max_over_ground_truths(
    metric_fn: Callable[[str, str], float],
    prediction: str,
    ground_truths: Sequence[str],
) -> float:
    if not ground_truths:
        return 0.0
    return max(metric_fn(prediction, ground_truth) for ground_truth in ground_truths)


def ensure_text_list(value: Any) -> list[str]:
    if isinstance(value, str):
        return [value]
    if isinstance(value, list):
        return [str(item) for item in value]
    return []
