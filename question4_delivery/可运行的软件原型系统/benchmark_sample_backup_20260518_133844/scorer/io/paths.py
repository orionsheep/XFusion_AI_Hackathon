from __future__ import annotations

"""Path helpers for modules that need to create output directories."""

from pathlib import Path


def ensure_directory(path: Path) -> Path:
    """Create a directory tree if needed and return the same path."""
    path.mkdir(parents=True, exist_ok=True)
    return path
