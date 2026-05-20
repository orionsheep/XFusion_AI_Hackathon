from __future__ import annotations

from difflib import SequenceMatcher
from datetime import date, datetime
import re

from .models import QueryIntent, TenderRecord, normalize_space, unique_preserve_order
from .nlp import CITY_TO_PROVINCE, DISTRICT_TO_PARENT, PROVINCE_ALIASES


NOISE_PATTERNS = [
    r"当前位置[:：].*",
    r"分享到.*",
    r"打印本页.*",
    r"关闭窗口.*",
    r"版权.*",
    r"ICP备.*",
]

GENERIC_TENDER_KEYWORDS = {"招投标", "招标", "采购", "中标", "成交"}

KEYWORD_ALIASES = {
    "服务器": ("服务器", "算力服务器", "国产化服务器", "机架式服务器"),
    "充电桩": ("充电桩", "充换电", "充电设施", "汽车充电"),
    "软件": ("软件", "信息化", "管理系统", "业务系统", "平台建设"),
    "交换机": ("交换机", "网络交换设备", "网络设备"),
}


def clean_text(text: str, max_chars: int = 900) -> str:
    cleaned = normalize_space(text)
    for pattern in NOISE_PATTERNS:
        cleaned = re.sub(pattern, "", cleaned)
    cleaned = normalize_space(cleaned)
    if len(cleaned) > max_chars:
        return cleaned[:max_chars].rstrip() + "..."
    return cleaned


def deduplicate_records(records: list[TenderRecord]) -> list[TenderRecord]:
    deduped: list[TenderRecord] = []
    for record in records:
        target = _find_duplicate(deduped, record)
        if target is None:
            deduped.append(record)
        else:
            _merge_record(target, record)
    return deduped


def filter_records(records: list[TenderRecord], intent: QueryIntent) -> list[TenderRecord]:
    filtered: list[TenderRecord] = []
    for record in records:
        haystack = f"{record.title} {record.summary}"
        if not _matches_keyword(haystack, intent):
            continue
        if not _matches_region(record, haystack, intent):
            continue
        parsed_date = parse_date(record.publish_date)
        if parsed_date and not (intent.start_date <= parsed_date <= intent.end_date):
            continue
        filtered.append(record)
    return filtered


def _matches_keyword(haystack: str, intent: QueryIntent) -> bool:
    keyword = normalize_space(intent.keyword)
    if not keyword:
        return True

    text = normalize_space(haystack)
    compact_text = _compact_match_text(text)
    if keyword in GENERIC_TENDER_KEYWORDS:
        generic_aliases = GENERIC_TENDER_KEYWORDS | {"公告", "询价", "磋商", "比选"}
        return any(alias in compact_text for alias in generic_aliases)

    aliases = KEYWORD_ALIASES.get(keyword, (keyword,))
    return any(_compact_match_text(alias) in compact_text for alias in aliases if alias)


def _matches_region(record: TenderRecord, haystack: str, intent: QueryIntent) -> bool:
    if not (intent.region or intent.province or intent.city or intent.district):
        return True

    source_text = normalize_space(record.source)
    evidence_text = normalize_space(f"{haystack} {source_text}")
    target_aliases = _target_region_aliases(intent)
    if _has_other_region_evidence(evidence_text, intent):
        return False

    if any(alias and alias in evidence_text for alias in target_aliases):
        return True

    # Generic "河南招标" style queries rely more heavily on source-side region
    # filters. Keep those soft hits only when no conflicting region is visible.
    if normalize_space(intent.keyword) in GENERIC_TENDER_KEYWORDS:
        return True

    return False


def _compact_match_text(value: str) -> str:
    return re.sub(r"[\s\-—–_，,。.【】\[\]（）()：:；;、/]+", "", normalize_space(value)).lower()


def _target_region_aliases(intent: QueryIntent) -> set[str]:
    aliases = {part for part in (intent.region, intent.province, intent.city, intent.district) if part}
    province = _target_province(intent)
    if province:
        aliases.add(province)
        aliases.add(f"{province}省")
        aliases.add(f"{province}市")
        aliases.update(alias for alias, canonical in PROVINCE_ALIASES.items() if canonical == province)
    return aliases


def _target_province(intent: QueryIntent) -> str | None:
    if intent.province:
        return intent.province
    for value in (intent.region, intent.city, intent.district):
        if not value:
            continue
        if value in PROVINCE_ALIASES:
            return PROVINCE_ALIASES[value]
        if value in CITY_TO_PROVINCE:
            return CITY_TO_PROVINCE[value]
        if value in DISTRICT_TO_PARENT:
            return DISTRICT_TO_PARENT[value][0]
    return None


def _target_city(intent: QueryIntent) -> str | None:
    if intent.city:
        return intent.city
    for value in (intent.region, intent.district):
        if not value:
            continue
        if value in CITY_TO_PROVINCE:
            return value
        if value in DISTRICT_TO_PARENT:
            return DISTRICT_TO_PARENT[value][1]
    return None


def _has_other_region_evidence(text: str, intent: QueryIntent) -> bool:
    target_province = _target_province(intent)
    if not target_province:
        return False
    target_city = _target_city(intent)
    target_district = intent.district

    for alias, province in PROVINCE_ALIASES.items():
        if province != target_province and alias in text:
            return True
    for city, province in CITY_TO_PROVINCE.items():
        if city not in text:
            continue
        if province != target_province:
            return True
        if target_city and city != target_city:
            return True
    for district, (province, city) in DISTRICT_TO_PARENT.items():
        if district not in text:
            continue
        if province != target_province:
            return True
        if target_city and city != target_city:
            return True
        if target_district and district != target_district:
            return True
    return False


def attach_risk(record: TenderRecord, today: date | None = None) -> TenderRecord:
    today = today or date.today()
    deadline = record.deadline or extract_deadline(f"{record.title} {record.summary}")
    record.deadline = deadline
    parsed = parse_date(deadline or "")
    if parsed is None:
        record.risk = "需人工确认截止时间"
    else:
        days = (parsed - today).days
        if days < 0:
            record.risk = f"已截止 {abs(days)} 天"
        elif days <= 3:
            record.risk = f"高风险：距截止仅 {days} 天"
        elif days <= 7:
            record.risk = f"中风险：距截止 {days} 天"
        else:
            record.risk = f"低风险：距截止 {days} 天"
    return record


def extract_deadline(text: str) -> str | None:
    patterns = [
        r"(?:截止|递交|开标|投标).*?(\d{4}[-年/]\d{1,2}[-月/]\d{1,2})",
        r"(\d{4}[-年/]\d{1,2}[-月/]\d{1,2}).{0,12}(?:截止|递交|开标|投标)",
    ]
    for pattern in patterns:
        match = re.search(pattern, text)
        if match:
            return normalize_space(match.group(1)).replace("年", "-").replace("月", "-").replace("/", "-").replace("日", "")
    return None


def parse_date(value: str) -> date | None:
    value = normalize_space(value)
    match = re.search(r"(\d{4})[-年/](\d{1,2})[-月/](\d{1,2})", value)
    if not match:
        return None
    try:
        return date(int(match.group(1)), int(match.group(2)), int(match.group(3)))
    except ValueError:
        return None


def _find_duplicate(records: list[TenderRecord], candidate: TenderRecord) -> TenderRecord | None:
    for record in records:
        if candidate.url and candidate.url == record.url:
            return record
        same_day = bool(candidate.publish_date and candidate.publish_date == record.publish_date)
        title_ratio = SequenceMatcher(None, record.normalized_title, candidate.normalized_title).ratio()
        if same_day and title_ratio >= 0.88:
            return record
    return None


def _merge_record(target: TenderRecord, source: TenderRecord) -> None:
    target_sources = [part for part in target.source.split("、") if part]
    target.source = "、".join(unique_preserve_order(target_sources + [source.source]))
    target.source_urls = unique_preserve_order(target.source_urls + source.source_urls + [source.url])
    target.attachment_urls = unique_preserve_order(target.attachment_urls + source.attachment_urls)
    if len(source.summary) > len(target.summary):
        target.summary = source.summary
    if not target.deadline and source.deadline:
        target.deadline = source.deadline
