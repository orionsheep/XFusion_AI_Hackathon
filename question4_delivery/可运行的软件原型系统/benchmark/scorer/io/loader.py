from __future__ import annotations

"""Small JSON loading helpers used by the scoring pipeline."""

import json
from pathlib import Path
from typing import Any


def _load_json(file_path: Path) -> dict[str, Any]:
    with file_path.open("r", encoding="utf-8") as file:
        data = json.load(file)
    if not isinstance(data, dict):
        raise ValueError(f"JSON root must be an object: {file_path}")
    return data


def load_ground_truth(file_path: Path) -> dict[str, Any]:
    return _load_json(file_path)


def load_submission(file_path: Path) -> dict[str, Any]:
    return _load_json(file_path)
