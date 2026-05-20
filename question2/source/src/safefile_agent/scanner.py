from __future__ import annotations

import hashlib
import mimetypes
import time
from collections import Counter
from collections.abc import Callable
from pathlib import Path

from .models import DirectoryAnalysis, FileSnapshot
from .ocr import OCR_IMAGE_EXTENSIONS, extract_ocr_text, is_ocr_enabled


IGNORED_DIRS = {
    ".git",
    ".hg",
    ".svn",
    ".idea",
    ".vscode",
    ".safefile_agent",
    "__pycache__",
    "node_modules",
    ".plastic",
    ".gradle",
    ".next",
    ".nuxt",
    ".venv",
    "venv",
    "env",
    "Library",
    "Logs",
    "Temp",
    "Build",
    "Builds",
    "obj",
    "bin",
    "dist",
    "target",
    "DerivedData",
}

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".tiff", ".svg"}
VIDEO_EXTENSIONS = {".mp4", ".mov", ".mkv", ".avi", ".webm", ".wmv"}
AUDIO_EXTENSIONS = {".mp3", ".wav", ".flac", ".m4a", ".aac", ".ogg"}
DOCUMENT_EXTENSIONS = {
    ".txt",
    ".md",
    ".pdf",
    ".doc",
    ".docx",
    ".xls",
    ".xlsx",
    ".ppt",
    ".pptx",
    ".csv",
    ".rtf",
}
CODE_EXTENSIONS = {
    ".py",
    ".js",
    ".ts",
    ".tsx",
    ".jsx",
    ".java",
    ".go",
    ".rs",
    ".cpp",
    ".c",
    ".h",
    ".cs",
    ".php",
    ".rb",
    ".json",
    ".yaml",
    ".yml",
    ".toml",
    ".html",
    ".css",
    ".sql",
    ".sh",
    ".ps1",
}
ARCHIVE_EXTENSIONS = {".zip", ".rar", ".7z", ".tar", ".gz", ".bz2", ".xz"}
TEMP_EXTENSIONS = {".tmp", ".temp", ".bak", ".cache", ".part", ".crdownload", ".old"}
TEXT_PREVIEW_EXTENSIONS = {
    ".txt",
    ".md",
    ".csv",
    ".json",
    ".yaml",
    ".yml",
    ".toml",
    ".py",
    ".js",
    ".ts",
    ".html",
    ".css",
    ".sql",
    ".sh",
    ".ps1",
}


def scan_directory(
    root: str | Path,
    stale_days: int = 180,
    max_files: int = 5000,
    hash_size_limit: int = 20 * 1024 * 1024,
    progress_callback: Callable[[int], None] | None = None,
    enable_ocr: bool | None = None,
    ocr_text_extractor: Callable[[Path], str] | None = None,
) -> DirectoryAnalysis:
    root_path = Path(root).expanduser().resolve()
    if not root_path.exists():
        raise FileNotFoundError(root_path)
    if not root_path.is_dir():
        raise NotADirectoryError(root_path)

    files: list[FileSnapshot] = []
    skipped_dirs: set[str] = set()
    truncated = False
    cutoff = time.time() - stale_days * 24 * 60 * 60
    for path in _walk_files(root_path, skipped_dirs):
        if len(files) >= max_files:
            truncated = True
            break
        if not path.is_file():
            continue
        files.append(
            _snapshot_file(
                root_path,
                path,
                cutoff,
                hash_size_limit,
                enable_ocr=is_ocr_enabled(enable_ocr),
                ocr_text_extractor=ocr_text_extractor,
            )
        )
        if progress_callback:
            progress_callback(len(files))

    category_counts = Counter(item.category for item in files)
    extension_counts = Counter(item.extension or "<none>" for item in files)
    summary = {
        "total_files": len(files),
        "total_bytes": sum(item.size_bytes for item in files),
        "categories": dict(sorted(category_counts.items())),
        "extensions": dict(sorted(extension_counts.items())),
        "stale_files": sum(1 for item in files if "stale" in item.signals),
        "ocr_files": sum(1 for item in files if "ocr" in item.signals),
        "skipped_dirs": sorted(skipped_dirs),
        "truncated": truncated,
        "max_files": max_files,
    }
    return DirectoryAnalysis(root=root_path, files=files, summary=summary)


def _walk_files(root: Path, skipped_dirs: set[str]):
    stack = [root]
    while stack:
        directory = stack.pop()
        try:
            entries = sorted(directory.iterdir(), key=lambda item: item.name.lower())
        except OSError:
            skipped_dirs.add(directory.name)
            continue
        for entry in entries:
            if entry.is_dir():
                if _is_ignored_dir(entry):
                    skipped_dirs.add(entry.name)
                    continue
                stack.append(entry)
            elif entry.is_file():
                yield entry


def _is_ignored_dir(path: Path) -> bool:
    return path.name in IGNORED_DIRS or path.name.startswith(".")


def _snapshot_file(
    root: Path,
    path: Path,
    stale_cutoff: float,
    hash_size_limit: int,
    enable_ocr: bool = False,
    ocr_text_extractor: Callable[[Path], str] | None = None,
) -> FileSnapshot:
    try:
        stat = path.stat()
    except OSError:
        stat = None
    if stat is None:
        size_bytes = 0
        modified_at = accessed_at = created_at = 0.0
    else:
        size_bytes = stat.st_size
        modified_at = stat.st_mtime
        accessed_at = stat.st_atime
        created_at = stat.st_ctime
    extension = path.suffix.lower()
    signals: list[str] = []
    if stat is not None and stat.st_mtime < stale_cutoff:
        signals.append("stale")
    if path.name.lower().startswith(("~$", "tmp", "temp")):
        signals.append("temporary-name")
    if size_bytes > hash_size_limit:
        signals.append("large-skip-hash")
    content_preview, preview_signals = _preview_text(path, extension, enable_ocr, ocr_text_extractor)
    signals.extend(preview_signals)
    return FileSnapshot(
        relative_path=path.relative_to(root).as_posix(),
        absolute_path=path,
        name=path.name,
        extension=extension,
        category=categorize_extension(extension),
        mime_type=mimetypes.guess_type(path.name)[0] or "application/octet-stream",
        size_bytes=size_bytes,
        modified_at=modified_at,
        accessed_at=accessed_at,
        created_at=created_at,
        sha256="" if size_bytes > hash_size_limit else _sha256(path),
        content_preview=content_preview,
        signals=signals,
    )


def categorize_extension(extension: str) -> str:
    if extension in IMAGE_EXTENSIONS:
        return "image"
    if extension in VIDEO_EXTENSIONS:
        return "video"
    if extension in AUDIO_EXTENSIONS:
        return "audio"
    if extension in TEMP_EXTENSIONS:
        return "temporary"
    if extension in ARCHIVE_EXTENSIONS:
        return "archive"
    if extension in DOCUMENT_EXTENSIONS:
        return "document"
    if extension in CODE_EXTENSIONS:
        return "code"
    return "unknown"


def _content_preview(path: Path, extension: str, limit: int = 1200) -> str:
    if extension not in TEXT_PREVIEW_EXTENSIONS:
        return ""
    try:
        text = path.read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return ""
    return " ".join(text[:limit].split())


def _preview_text(
    path: Path,
    extension: str,
    enable_ocr: bool,
    ocr_text_extractor: Callable[[Path], str] | None,
    limit: int = 1200,
) -> tuple[str, list[str]]:
    text_preview = _content_preview(path, extension, limit=limit)
    if text_preview or not enable_ocr or extension not in OCR_IMAGE_EXTENSIONS:
        return text_preview, []
    extractor = ocr_text_extractor or extract_ocr_text
    try:
        ocr_text = " ".join(extractor(path).split())[:limit]
    except Exception:
        return "", ["ocr-error"]
    if not ocr_text:
        return "", []
    return ocr_text, ["ocr"]


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    try:
        with path.open("rb") as handle:
            for chunk in iter(lambda: handle.read(1024 * 1024), b""):
                digest.update(chunk)
    except OSError:
        return ""
    return digest.hexdigest()
