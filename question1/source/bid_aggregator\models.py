from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
import hashlib
import re


@dataclass(frozen=True)
class QueryIntent:
    raw_query: str
    keyword: str
    region: str | None
    start_date: date
    end_date: date
    frequency: str | None = None
    send_time: str | None = None
    weekday: str | None = None
    month_day: int | None = None
    interval_minutes: int | None = None
    run_date: date | None = None
    province: str | None = None
    city: str | None = None
    district: str | None = None

    @property
    def task_id(self) -> str:
        base = "|".join(
            [
                self.raw_query,
                self.keyword,
                self.region or "",
                self.province or "",
                self.city or "",
                self.district or "",
                self.start_date.isoformat(),
                self.end_date.isoformat(),
                self.frequency or "",
                self.send_time or "",
                self.weekday or "",
                str(self.month_day or ""),
                str(self.interval_minutes or ""),
                self.run_date.isoformat() if self.run_date else "",
            ]
        )
        return hashlib.sha1(base.encode("utf-8")).hexdigest()[:16]


@dataclass
class TenderRecord:
    title: str
    publish_date: str
    source: str
    url: str
    summary: str
    attachment_urls: list[str] = field(default_factory=list)
    deadline: str | None = None
    risk: str | None = None
    source_urls: list[str] = field(default_factory=list)
    llm_summary: str | None = None
    llm_risk: str | None = None
    action_suggestion: str | None = None

    def __post_init__(self) -> None:
        self.title = normalize_space(self.title)
        self.publish_date = normalize_space(self.publish_date)
        self.source = normalize_space(self.source)
        self.url = normalize_space(self.url)
        self.summary = normalize_space(self.summary)
        self.llm_summary = normalize_space(self.llm_summary)
        self.llm_risk = normalize_space(self.llm_risk)
        self.action_suggestion = normalize_space(self.action_suggestion)
        self.attachment_urls = unique_preserve_order(self.attachment_urls)
        if not self.source_urls and self.url:
            self.source_urls = [self.url]
        else:
            self.source_urls = unique_preserve_order(self.source_urls)

    @property
    def normalized_title(self) -> str:
        return re.sub(r"[\s\-—–_，,。.【】\[\]（）()：:；;]+", "", self.title).lower()

    @property
    def content_hash(self) -> str:
        base = "|".join([self.normalized_title, self.publish_date, self.url or self.summary[:120]])
        return hashlib.sha1(base.encode("utf-8")).hexdigest()


@dataclass
class SourceResult:
    source: str
    records: list[TenderRecord]
    error: str | None = None
    authenticated: bool = False
    requires_login: bool = False
    search_strategy: str | None = None
    authority_tier: str | None = None
    coverage: str | None = None
    matched_region: str | None = None
    smoke_status: str | None = None


@dataclass
class AgentStep:
    name: str
    status: str
    detail: str


@dataclass
class AgentTrace:
    enabled: bool = False
    model: str = ""
    summary: str = ""
    steps: list[AgentStep] = field(default_factory=list)
    error: str | None = None


@dataclass
class RunResult:
    intent: QueryIntent
    records: list[TenderRecord]
    output_path: str
    source_results: list[SourceResult]
    elapsed_seconds: float
    scheduled: bool = False
    agent_trace: AgentTrace | None = None
    raw_record_count: int = 0
    strict_record_count: int = 0
    fallback_record_count: int = 0
    used_loose_fallback: bool = False


def normalize_space(value: str | None) -> str:
    if not value:
        return ""
    return re.sub(r"\s+", " ", value).strip()


def unique_preserve_order(values: list[str]) -> list[str]:
    seen: set[str] = set()
    result: list[str] = []
    for value in values:
        clean = normalize_space(value)
        if clean and clean not in seen:
            seen.add(clean)
            result.append(clean)
    return result
