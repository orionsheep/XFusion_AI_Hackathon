from __future__ import annotations

import argparse
import os
import time
from pathlib import Path


def create_benchmark_suite(root: str | Path, image_count: int = 200) -> Path:
    root_path = Path(root)
    root_path.mkdir(parents=True, exist_ok=True)
    _create_small(root_path / "benchmark_small")
    _create_risk(root_path / "benchmark_risk")
    _create_project(root_path / "benchmark_project")
    _create_image_scale(root_path / "benchmark_image_scale", image_count)
    return root_path


def _create_small(root: Path) -> None:
    root.mkdir(parents=True, exist_ok=True)
    _write(root / "invoice_001.txt", "Invoice paid by finance team.")
    (root / "bank_statement_2026.pdf").write_bytes(b"%PDF bank statement")
    _write(root / "course_notes.md", "Lecture notes and homework checklist.")
    (root / "syllabus.pdf").write_bytes(b"%PDF syllabus")
    (root / "offer_letter.docx").write_bytes(b"PK\x03\x04offer letter docx")
    _write(root / "meeting_report.txt", "Roadmap meeting report for product launch.")
    _write(root / "standup_notes.txt", "Daily sync action items and decisions.")
    (root / "screenshot_001.png").write_bytes(b"\x89PNG\r\nscreenshot")
    (root / "screen_capture_001.png").write_bytes(b"\x89PNG\r\nscreen capture")
    (root / "backup.zip").write_bytes(b"PK\x03\x04fake")
    old_archive = root / "old_backup.zip"
    old_archive.write_bytes(b"PK\x03\x04old")
    old_time = time.time() - 365 * 24 * 60 * 60
    os.utime(old_archive, (old_time, old_time))
    _write(root / "scratch.tmp", "temporary draft cache")


def _create_risk(root: Path) -> None:
    root.mkdir(parents=True, exist_ok=True)
    (root / "invoice.pdf.exe").write_bytes(b"MZ fake executable")
    _write(root / "cleanup.ps1", "Remove-Item *")
    _write(root / "budget.xlsm", "macro workbook placeholder")
    _write(root / "copy_a.txt", "duplicate payload")
    _write(root / "copy_b.txt", "duplicate payload")


def _create_project(root: Path) -> None:
    root.mkdir(parents=True, exist_ok=True)
    _write(root / "Assets" / "Scripts" / "PlayerController.cs", "class PlayerController {}")
    _write(root / "ProjectSettings" / "ProjectVersion.txt", "m_EditorVersion: 2023")
    _write(root / "Library" / "cache.bin", "generated cache should be skipped")
    _write(root / "Logs" / "import.log", "generated log should be skipped")
    _write(root / "README.md", "Unity-like project benchmark.")


def _create_image_scale(root: Path, image_count: int) -> None:
    root.mkdir(parents=True, exist_ok=True)
    for index in range(image_count):
        prefix = "screenshot" if index % 10 == 0 else "photo"
        (root / f"{prefix}_{index:05d}.jpg").write_bytes(f"\xff\xd8\xff {prefix} {index}".encode("utf-8"))


def _write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Create SafeFile Agent benchmark scenarios.")
    parser.add_argument("root", nargs="?", default="benchmarks")
    parser.add_argument("--image-count", type=int, default=200)
    args = parser.parse_args()
    created = create_benchmark_suite(args.root, image_count=args.image_count)
    print(f"Created benchmark suite at {created.resolve()}")
