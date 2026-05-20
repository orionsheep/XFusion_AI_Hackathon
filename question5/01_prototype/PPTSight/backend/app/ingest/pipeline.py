from __future__ import annotations

from pathlib import Path

from backend.app.models import PageRecord

from .converter import convert_legacy_ppt_to_pdf
from .pdf_parser import parse_pdf
from .ppt_binary_parser import parse_legacy_ppt_binary
from .pptx_parser import parse_pptx


def parse_document(path: str | Path, work_dir: str | Path | None = None) -> list[PageRecord]:
    source = Path(path)
    suffix = source.suffix.lower()
    if suffix == ".pdf":
        return parse_pdf(source)
    if suffix == ".pptx":
        return parse_pptx(source)
    if suffix == ".ppt":
        if work_dir is not None:
            try:
                converted = convert_legacy_ppt_to_pdf(source, work_dir)
                return parse_pdf(converted)
            except RuntimeError as exc:
                pages = parse_legacy_ppt_binary(source)
                if pages:
                    return pages
                raise RuntimeError(f"{exc} Binary text fallback did not find readable slide text.") from exc
        pages = parse_legacy_ppt_binary(source)
        if pages:
            return pages
        raise RuntimeError("A work_dir is required to convert legacy .ppt files.")
    raise ValueError(f"Unsupported document type: {source.suffix}")
