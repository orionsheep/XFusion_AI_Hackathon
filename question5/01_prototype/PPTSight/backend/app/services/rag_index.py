from __future__ import annotations

import re
from typing import Any


NUMBER_FACT_RE = re.compile(
    r"(?:[<>≤≥]|约|~)?\s?(?:[$€¥￥]\d+(?:\.\d+)?\s?(?:B|M|万|亿)?|\d+(?:\.\d+)?\s?(?:%|万|亿|个|倍|小时|分钟|周|年|kg|kW|MWh|GW|GB|TB|英寸|LPM|°C|℃|mm|cm|nm|μm|um)?)",
    re.IGNORECASE,
)


def build_chunks(text: str, max_chars: int = 420, overlap_chars: int = 60) -> list[dict[str, str | int]]:
    cleaned = re.sub(r"\s+", " ", text).strip()
    if not cleaned:
        return []

    segments = [segment.strip() for segment in re.split(r"(?<=[。！？；;])\s*|\n+", cleaned) if segment.strip()]
    chunks: list[dict[str, str | int]] = []
    current = ""
    for segment in segments:
        if current and len(current) + len(segment) + 1 > max_chars:
            chunks.append(_chunk_payload(current))
            overlap = current[-overlap_chars:].strip() if overlap_chars > 0 else ""
            current = f"{overlap} {segment}".strip() if overlap else segment
        else:
            current = f"{current} {segment}".strip() if current else segment

        while len(current) > max_chars:
            chunk_text = current[:max_chars].strip()
            chunks.append(_chunk_payload(chunk_text))
            current = current[max(0, max_chars - overlap_chars) :].strip()

    if current:
        chunks.append(_chunk_payload(current))

    deduped: list[dict[str, str | int]] = []
    seen: set[str] = set()
    for chunk in chunks:
        key = str(chunk["chunkText"])
        if key in seen:
            continue
        seen.add(key)
        deduped.append(chunk)
    return deduped


def extract_numeric_facts(text: str) -> list[dict[str, str]]:
    cleaned = re.sub(r"\s+", " ", text).strip()
    facts: list[dict[str, str]] = []
    seen: set[tuple[str, str]] = set()
    for match in NUMBER_FACT_RE.finditer(cleaned):
        value = _normalize_value(match.group(0))
        if not re.search(r"\d", value):
            continue
        context = cleaned[max(0, match.start() - 56) : min(len(cleaned), match.end() + 56)].strip()
        subject = _subject_from_context(context, value)
        unit = _unit_from_value(value)
        key = (value, context)
        if key in seen:
            continue
        seen.add(key)
        facts.append(
            {
                "subject": subject,
                "predicate": _predicate_from_context(context),
                "value": value,
                "unit": unit,
                "context": context,
            }
        )
    return facts


def table_contexts(tables: list[dict[str, Any]]) -> list[str]:
    contexts: list[str] = []
    seen: set[str] = set()
    for table_index, rows in _iter_table_rows(tables):
        if not rows:
            continue
        headers, data_rows = _table_headers_and_rows(rows)
        for row_index, row in enumerate(data_rows, start=1):
            pairs = _row_pairs(headers, row)
            if not pairs:
                continue
            context = f"表格{table_index} 行{row_index} " + "；".join(
                f"{header}={value}" for header, value in pairs
            )
            if context in seen:
                continue
            seen.add(context)
            contexts.append(context)
    return contexts


def table_numeric_facts(tables: list[dict[str, Any]]) -> list[dict[str, str]]:
    facts: list[dict[str, str]] = []
    seen: set[tuple[str, str, str]] = set()
    for table_index, rows in _iter_table_rows(tables):
        headers, data_rows = _table_headers_and_rows(rows)
        for row_index, row in enumerate(data_rows, start=1):
            pairs = _row_pairs(headers, row)
            if not pairs:
                continue
            row_label = _row_label(pairs) or f"表格{table_index}行{row_index}"
            context = f"表格{table_index} 行{row_index} " + "；".join(
                f"{header}={value}" for header, value in pairs
            )
            for header, cell in pairs:
                for match in NUMBER_FACT_RE.finditer(cell):
                    value = _normalize_value(match.group(0))
                    if not re.search(r"\d", value):
                        continue
                    predicate = _table_predicate(header, row_label)
                    key = (row_label, predicate, value)
                    if key in seen:
                        continue
                    seen.add(key)
                    facts.append(
                        {
                            "subject": row_label,
                            "predicate": predicate,
                            "value": value,
                            "unit": _unit_from_value(value),
                            "context": context,
                        }
                    )
    return facts


def _chunk_payload(text: str) -> dict[str, str | int]:
    return {
        "chunkText": text.strip(),
        "tokenCount": max(1, len(text.strip()) // 2),
        "embeddingId": "",
    }


def _normalize_value(value: str) -> str:
    return value.replace(" ", "").replace("％", "%").replace("￥", "¥").strip("，,。.;；:：、）)]】")


def _unit_from_value(value: str) -> str:
    if value.startswith("$"):
        return "$"
    if value.startswith("€"):
        return "€"
    if value.startswith("¥"):
        return "¥"
    match = re.search(r"(%|万|亿|个|倍|小时|分钟|周|年|kg|kW|MWh|GW|GB|TB|英寸|LPM|°C|℃|mm|cm|nm|μm|um|B|M)$", value, re.IGNORECASE)
    return match.group(1) if match else ""


def _subject_from_context(context: str, value: str) -> str:
    before = context.split(value, 1)[0] if value in context else context
    before = re.split(r"[。！？；;，,]", before)[-1]
    return before[-36:].strip() or context[:36].strip()


def _predicate_from_context(context: str) -> str:
    for predicate in ["达到", "高达", "提升", "降低", "增长", "支持", "占比", "为", "是"]:
        if predicate in context:
            return predicate
    return ""


def _iter_table_rows(tables: list[dict[str, Any]]) -> list[tuple[int, list[list[str]]]]:
    normalized: list[tuple[int, list[list[str]]]] = []
    for index, table in enumerate(tables or [], start=1):
        raw_rows = table.get("rows") if isinstance(table, dict) else None
        if not isinstance(raw_rows, list):
            continue
        rows: list[list[str]] = []
        for raw_row in raw_rows:
            if not isinstance(raw_row, list):
                continue
            row = [_clean_cell(cell) for cell in raw_row]
            if any(row):
                rows.append(row)
        if rows:
            normalized.append((index, rows))
    return normalized


def _table_headers_and_rows(rows: list[list[str]]) -> tuple[list[str], list[list[str]]]:
    if len(rows) <= 1:
        width = max((len(row) for row in rows), default=0)
        return [f"列{index}" for index in range(1, width + 1)], rows
    header_width = max(len(rows[0]), max(len(row) for row in rows[1:]))
    headers = []
    for index in range(header_width):
        raw = rows[0][index] if index < len(rows[0]) else ""
        headers.append(raw or f"列{index + 1}")
    return headers, rows[1:]


def _row_pairs(headers: list[str], row: list[str]) -> list[tuple[str, str]]:
    pairs: list[tuple[str, str]] = []
    width = max(len(headers), len(row))
    for index in range(width):
        value = row[index] if index < len(row) else ""
        if not value:
            continue
        header = headers[index] if index < len(headers) and headers[index] else f"列{index + 1}"
        pairs.append((_clean_cell(header), value))
    return pairs


def _row_label(pairs: list[tuple[str, str]]) -> str:
    for header, value in pairs:
        if header in {"型号", "名称", "产品", "项目", "指标", "参数", "能力", "功能"}:
            return value
    for _header, value in pairs:
        if not NUMBER_FACT_RE.fullmatch(value):
            return value
    return pairs[0][1] if pairs else ""


def _table_predicate(header: str, row_label: str) -> str:
    if header in {"数值", "值", "参数值"} and row_label:
        return row_label
    return header or "数值"


def _clean_cell(value: Any) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()
