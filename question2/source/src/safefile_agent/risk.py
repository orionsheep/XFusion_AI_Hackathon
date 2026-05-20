from __future__ import annotations

from pathlib import Path

from .models import FileSnapshot


EXECUTABLE_EXTENSIONS = {
    ".exe",
    ".msi",
    ".scr",
    ".com",
    ".bat",
    ".cmd",
    ".ps1",
    ".vbs",
    ".js",
    ".jse",
    ".wsf",
    ".jar",
}
MACRO_DOCUMENT_EXTENSIONS = {".docm", ".xlsm", ".pptm"}
DOCUMENT_LURE_EXTENSIONS = {".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".jpg", ".png", ".zip"}


def risky_file_reasons(item: FileSnapshot) -> tuple[list[str], list[str]]:
    name = item.name.lower()
    suffixes = [suffix.lower() for suffix in Path(name).suffixes]
    reasons: list[str] = []
    flags = ["security-risk"]

    if item.extension in EXECUTABLE_EXTENSIONS:
        reasons.append("Executable or script file type requires review before moving.")
        flags.append("executable-or-script")
    if item.extension in MACRO_DOCUMENT_EXTENSIONS:
        reasons.append("Macro-enabled Office document requires review.")
        flags.append("macro-document")
    if len(suffixes) >= 2 and suffixes[-1] in EXECUTABLE_EXTENSIONS and any(suffix in DOCUMENT_LURE_EXTENSIONS for suffix in suffixes[:-1]):
        reasons.append("Double extension looks like a document or media file but ends as executable/script.")
        flags.append("double-extension")

    return reasons, flags
