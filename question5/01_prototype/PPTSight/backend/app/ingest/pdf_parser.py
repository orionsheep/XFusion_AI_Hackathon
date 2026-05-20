from __future__ import annotations

import re
from pathlib import Path

from pypdf import PdfReader

from backend.app.models import PageRecord


def parse_pdf(path: str | Path) -> list[PageRecord]:
    source = Path(path)
    reader = PdfReader(str(source))
    pages: list[PageRecord] = []
    for index, page in enumerate(reader.pages, start=1):
        text = _clean_text(page.extract_text() or "")
        pages.append(
            PageRecord(
                doc_id=source.name,
                page=index,
                kind="pdf",
                title=_first_line(text),
                text=text,
            )
        )
    return pages


def _clean_text(value: str) -> str:
    return re.sub(r"\s+", " ", value).strip()


def _first_line(value: str) -> str:
    return value[:120].strip()

