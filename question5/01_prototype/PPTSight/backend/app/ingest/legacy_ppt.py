from __future__ import annotations

import shutil
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class LegacyPptInspection:
    source_path: Path
    kind: str
    status: str
    converter_path: str | None
    message: str


def inspect_legacy_ppt(path: str | Path) -> LegacyPptInspection:
    source = Path(path)
    converter = shutil.which("soffice") or shutil.which("libreoffice")
    if converter:
        return LegacyPptInspection(
            source_path=source,
            kind="ppt",
            status="conversion_available",
            converter_path=converter,
            message="LibreOffice headless conversion is available.",
        )
    return LegacyPptInspection(
        source_path=source,
        kind="ppt",
        status="conversion_unavailable",
        converter_path=None,
        message="Install LibreOffice to convert legacy .ppt files before parsing.",
    )

