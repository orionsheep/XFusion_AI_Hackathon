from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


@dataclass(frozen=True)
class PageRecord:
    doc_id: str
    page: int
    kind: str
    title: str = ""
    text: str = ""
    tables: list[dict[str, Any]] = field(default_factory=list)
    visual_caption: str = ""
    entities: list[str] = field(default_factory=list)
    numbers: list[dict[str, str]] = field(default_factory=list)
    thumbnail_path: str = ""


@dataclass(frozen=True)
class Evidence:
    doc_id: str
    page: int
    quote: str

