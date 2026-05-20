from __future__ import annotations

import re
from pathlib import Path

from backend.app.models import PageRecord


PRINTABLE_RUN_RE = re.compile(
    r"[A-Za-z0-9\u4e00-\u9fff%$€¥￥.,，。:：;；、（）()\[\]【】<>≤≥=+\-—_/\\\s]{6,}"
)
SLIDE_MARKER_RE = re.compile(r"___PPT(\d+)", re.IGNORECASE)
DOMAIN_TOKEN_RE = re.compile(r"UAM|TMDs?|Raman|AFM|SHG|CVD|ISO", re.IGNORECASE)
KEYWORD_RE = re.compile(
    r"(?<![A-Za-z])(?:UAM|TMDs?|Raman|AFM|SHG|CVD|ISO)(?![A-Za-z])|市场|规模|预测|增长|"
    r"技术|监测|良率|成本|瓶颈|标准|法规|路线|应用|石墨烯|半导体|准确率|效率|"
    r"数量|容量|芯片|平台|智能|材料|晶圆|英寸|美元|部署|诊断",
    re.IGNORECASE,
)


def parse_legacy_ppt_binary(path: str | Path) -> list[PageRecord]:
    source = Path(path)
    data = source.read_bytes()
    candidates: list[tuple[int, float, str]] = []

    for decoded in _decoded_streams(data):
        for slide_no, block in _slide_blocks(decoded):
            text = _extract_text(block)
            if not text:
                continue
            score = _signal_score(text)
            candidates.append((slide_no, score, text))

    if not candidates:
        text = _extract_text(" ".join(_decoded_streams(data)))
        if text:
            candidates.append((1, _signal_score(text), text))

    pages: list[PageRecord] = []
    seen: set[str] = set()
    for _slide_no, _score, text in candidates:
        fingerprint = re.sub(r"\W+", "", text.lower())[:160]
        if not fingerprint or fingerprint in seen:
            continue
        seen.add(fingerprint)
        pages.append(
            PageRecord(
                doc_id=source.name,
                page=len(pages) + 1,
                kind="ppt",
                title=text[:120].strip(),
                text=text,
            )
        )
        if len(pages) >= 120:
            break
    return pages


def _decoded_streams(data: bytes) -> list[str]:
    streams: list[str] = []
    for offset in (0, 1):
        streams.append(data[offset:].decode("utf-16le", errors="ignore"))
    for encoding in ("utf-8", "latin1"):
        streams.append(data.decode(encoding, errors="ignore"))
    return streams


def _slide_blocks(text: str) -> list[tuple[int, str]]:
    matches = list(SLIDE_MARKER_RE.finditer(text))
    if not matches:
        return [(1, text)]

    blocks: list[tuple[int, str]] = []
    for index, match in enumerate(matches):
        end = matches[index + 1].start() if index + 1 < len(matches) else len(text)
        slide_no = int(match.group(1))
        blocks.append((slide_no, text[match.start() : end]))
    return blocks


def _extract_text(text: str) -> str:
    lines: list[str] = []
    for match in PRINTABLE_RUN_RE.finditer(text):
        for line in _candidate_segments(_clean_run(match.group(0))):
            if _is_signal_line(line):
                lines.append(line)
    if not lines:
        return ""

    compacted: list[str] = []
    seen: set[str] = set()
    for line in lines:
        key = re.sub(r"\s+", "", line.lower())
        if key in seen:
            continue
        seen.add(key)
        compacted.append(line)
    return re.sub(r"\s+", " ", " ".join(compacted)).strip()


def _clean_run(value: str) -> str:
    value = value.replace("\x00", " ")
    value = re.sub(r"___PPT\d+", " ", value, flags=re.IGNORECASE)
    value = re.sub(r"\bText\s+\d+\b", " ", value, flags=re.IGNORECASE)
    value = re.sub(r"(?:[\d$%][\u4e00-\u9fff]){8,}", " ", value)
    value = re.sub(r"[A-Za-z][A-Za-z0-9]*", _strip_embedded_domain_noise, value)
    value = re.sub(r"\s+", " ", value)
    return value.strip(" \t\r\n|")


def _strip_embedded_domain_noise(match: re.Match[str]) -> str:
    token = match.group(0)
    if DOMAIN_TOKEN_RE.search(token) and not DOMAIN_TOKEN_RE.fullmatch(token):
        return " "
    return token


def _candidate_segments(value: str) -> list[str]:
    if len(value) <= 800:
        return [value]
    segments: list[str] = []
    for match in KEYWORD_RE.finditer(value):
        start = max(0, match.start() - 220)
        end = min(len(value), match.end() + 260)
        segments.append(value[start:end].strip())
    return segments or [value[:800].strip()]


def _is_signal_line(value: str) -> bool:
    if len(value) < 8:
        return False
    if not re.search(r"[A-Za-z\u4e00-\u9fff]", value):
        return False
    cjk_count = len(re.findall(r"[\u4e00-\u9fff]", value))
    latin_count = len(re.findall(r"[A-Za-z]", value))
    digit_count = len(re.findall(r"\d", value))
    content_count = cjk_count + latin_count + digit_count
    symbol_count = len(re.findall(r"[^\w\s\u4e00-\u9fff]", value))
    keyword_count = len(KEYWORD_RE.findall(value))
    if _looks_like_repeated_ascii_noise(value):
        return False
    if cjk_count < 3 and keyword_count == 0:
        return False
    if symbol_count / max(len(value), 1) > 0.35:
        return False
    if content_count / max(len(value), 1) < 0.45:
        return False
    if len(value) > 800 and keyword_count < 2 and cjk_count < 20:
        return False
    if keyword_count:
        return True
    has_number_or_unit = bool(re.search(r"\d|[%$€¥￥<>≤≥]", value))
    return has_number_or_unit and (cjk_count + latin_count) >= 4


def _looks_like_repeated_ascii_noise(value: str) -> bool:
    tokens = re.findall(r"[A-Za-z]{3,}\d*", value)
    if len(tokens) < 24:
        return False
    cjk_count = len(re.findall(r"[\u4e00-\u9fff]", value))
    latin_count = len(re.findall(r"[A-Za-z]", value))
    return len(set(tokens)) / len(tokens) < 0.25 and latin_count > max(20, cjk_count * 3)


def _signal_score(text: str) -> float:
    score = len(text) / 100.0
    score += 4.0 * len(KEYWORD_RE.findall(text))
    score += 2.0 * len(re.findall(r"\d+(?:\.\d+)?\s?(?:%|B|M|万|亿|年|英寸)", text, flags=re.IGNORECASE))
    return score
