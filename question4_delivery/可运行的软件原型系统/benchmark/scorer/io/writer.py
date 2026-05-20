from __future__ import annotations

"""Output writers with stable UTF-8 and newline behavior."""

import json
from pathlib import Path
from typing import Any


def write_json(file_path: Path, payload: dict[str, Any], pretty: bool = False) -> None:
    file_path.parent.mkdir(parents=True, exist_ok=True)
    with file_path.open("w", encoding="utf-8", newline="\n") as file:
        if pretty:
            json.dump(payload, file, ensure_ascii=False, indent=2)
            file.write("\n")
        else:
            json.dump(payload, file, ensure_ascii=False)
            file.write("\n")


def write_text(file_path: Path, content: str) -> None:
    file_path.parent.mkdir(parents=True, exist_ok=True)
    with file_path.open("w", encoding="utf-8", newline="\n") as file:
        file.write(content)
        if not content.endswith("\n"):
            file.write("\n")
