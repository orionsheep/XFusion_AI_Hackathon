from __future__ import annotations

import subprocess
from pathlib import Path

from .legacy_ppt import inspect_legacy_ppt


def convert_legacy_ppt_to_pdf(path: str | Path, output_dir: str | Path) -> Path:
    source = Path(path)
    target_dir = Path(output_dir)
    target_dir.mkdir(parents=True, exist_ok=True)
    inspection = inspect_legacy_ppt(source)
    if inspection.converter_path is None:
        raise RuntimeError(inspection.message)

    subprocess.run(
        [
            inspection.converter_path,
            "--headless",
            "--convert-to",
            "pdf",
            "--outdir",
            str(target_dir),
            str(source),
        ],
        check=True,
        capture_output=True,
        text=True,
    )
    return target_dir / f"{source.stem}.pdf"

