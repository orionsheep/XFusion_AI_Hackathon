from __future__ import annotations

import os
import time
from pathlib import Path


def create_demo_dataset(root: str | Path) -> Path:
    root_path = Path(root)
    root_path.mkdir(parents=True, exist_ok=True)

    downloads = root_path / "Downloads"
    desktop = root_path / "Desktop Dump"
    project = root_path / "Project Alpha"
    downloads.mkdir(exist_ok=True)
    desktop.mkdir(exist_ok=True)
    project.mkdir(exist_ok=True)

    _write(downloads / "invoice_2026_supplier.txt", "Invoice from supplier. Paid by finance team.")
    _write(downloads / "resume_alice.docx", "Fake DOCX placeholder for resume content.")
    _write(downloads / "python_course_notes.md", "# Python Course\nLecture notes and homework checklist.")
    _write(downloads / "scratch.tmp", "temporary cache file that should be reviewed.")
    _write(desktop / "meeting_notes.txt", "Roadmap meeting notes for the Q3 product launch.")
    _write(desktop / "final_v2_report.txt", "Project report final version two.")
    _write(project / "app.py", "print('hello SafeFile Agent')\n")
    (desktop / "screenshot_001.png").write_bytes(b"\x89PNG\r\n\x1a\nfake screenshot")
    (root_path / "old_backup.zip").write_bytes(b"PK\x03\x04fake archive")
    _write(root_path / "copy_a.txt", "same duplicated content")
    _write(root_path / "copy_b.txt", "same duplicated content")

    old_time = time.time() - 220 * 24 * 60 * 60
    os.utime(root_path / "old_backup.zip", (old_time, old_time))
    return root_path


def _write(path: Path, text: str) -> None:
    path.write_text(text, encoding="utf-8")


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Create a messy directory for SafeFile Agent demos.")
    parser.add_argument("root", nargs="?", default="demo_messy")
    args = parser.parse_args()
    created = create_demo_dataset(args.root)
    print(f"Created demo dataset at {created.resolve()}")

