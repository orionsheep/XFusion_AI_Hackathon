from __future__ import annotations

import re
import zipfile
from pathlib import Path
from xml.etree import ElementTree

from backend.app.models import PageRecord


SLIDE_RE = re.compile(r"ppt/slides/slide(\d+)\.xml$")


def parse_pptx(path: str | Path) -> list[PageRecord]:
    source = Path(path)
    with zipfile.ZipFile(source) as archive:
        slide_names = sorted(
            (name for name in archive.namelist() if SLIDE_RE.match(name)),
            key=lambda name: int(SLIDE_RE.match(name).group(1)),  # type: ignore[union-attr]
        )
        return [_parse_slide(source, archive, name) for name in slide_names]


def _parse_slide(source: Path, archive: zipfile.ZipFile, name: str) -> PageRecord:
    slide_no = int(SLIDE_RE.match(name).group(1))  # type: ignore[union-attr]
    root = ElementTree.fromstring(archive.read(name))
    parts = [element.text for element in root.iter() if element.tag.endswith("}t") and element.text]
    tables = _extract_tables(root)
    visual_caption = _extract_visual_caption(root)
    table_text = " ".join(" ".join(cell for cell in row) for table in tables for row in table["rows"])
    text = re.sub(r"\s+", " ", " ".join(parts + [table_text, visual_caption])).strip()
    return PageRecord(
        doc_id=source.name,
        page=slide_no,
        kind="pptx",
        title=text[:120].strip(),
        text=text,
        tables=tables,
        visual_caption=visual_caption,
    )


def _extract_tables(root: ElementTree.Element) -> list[dict[str, list[list[str]]]]:
    tables: list[dict[str, list[list[str]]]] = []
    for table in root.iter():
        if not table.tag.endswith("}tbl"):
            continue
        rows: list[list[str]] = []
        for row in table:
            if not row.tag.endswith("}tr"):
                continue
            cells: list[str] = []
            for cell in row:
                if not cell.tag.endswith("}tc"):
                    continue
                cell_text = re.sub(
                    r"\s+",
                    " ",
                    " ".join(element.text or "" for element in cell.iter() if element.tag.endswith("}t")),
                ).strip()
                cells.append(cell_text)
            if any(cells):
                rows.append(cells)
        if rows:
            tables.append({"rows": rows})
    return tables


def _extract_visual_caption(root: ElementTree.Element) -> str:
    captions: list[str] = []
    for element in root.iter():
        if not element.tag.endswith("}cNvPr"):
            continue
        name = (element.attrib.get("name") or "").strip()
        description = (element.attrib.get("descr") or element.attrib.get("title") or "").strip()
        if description:
            captions.append(description)
        elif name and not re.fullmatch(r"(Rectangle|TextBox|Title|Subtitle|Content Placeholder|Text Placeholder)\s*\d*", name, flags=re.IGNORECASE):
            captions.append(name)
    deduped = []
    seen = set()
    for caption in captions:
        if caption in seen:
            continue
        seen.add(caption)
        deduped.append(caption)
    return re.sub(r"\s+", " ", " | ".join(deduped)).strip()
