from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path


ENV_OCR_ENABLED = "SAFEFILE_OCR"
ENV_OCR_COMMAND = "SAFEFILE_OCR_COMMAND"
OCR_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp", ".tiff", ".tif", ".webp"}


def is_ocr_enabled(value: bool | None = None) -> bool:
    if value is not None:
        return value
    configured = os.environ.get(ENV_OCR_ENABLED, "").strip().lower()
    return configured in {"1", "true", "yes", "on"}


def extract_ocr_text(path: Path, timeout: float = 8.0) -> str:
    command = _ocr_command()
    if not command:
        return ""
    try:
        completed = subprocess.run(
            [command, str(path), "stdout", "--psm", "6"],
            capture_output=True,
            check=False,
            shell=False,
            text=True,
            timeout=timeout,
        )
    except (OSError, subprocess.TimeoutExpired):
        return ""
    if completed.returncode != 0:
        return ""
    return " ".join(completed.stdout.split())


def _ocr_command() -> str:
    configured = os.environ.get(ENV_OCR_COMMAND, "").strip()
    if configured:
        return configured
    return shutil.which("tesseract") or ""
