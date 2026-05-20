from __future__ import annotations

import os
import tempfile
import time
import unittest
from pathlib import Path

from tests.helpers import SRC  # noqa: F401

from safefile_agent.scanner import scan_directory


class ScannerTests(unittest.TestCase):
    def test_scans_recursive_inventory_and_ignores_hidden_work_dirs(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "notes").mkdir()
            (root / ".git").mkdir()
            (root / "notes" / "meeting_notes.txt").write_text("Roadmap meeting notes for the Q3 launch plan.", encoding="utf-8")
            (root / ".git" / "config").write_text("secret", encoding="utf-8")
            (root / "photo.jpg").write_bytes(b"\xff\xd8\xff\xe0demo")

            analysis = scan_directory(root)

            paths = {item.relative_path for item in analysis.files}
            self.assertEqual(analysis.root, root.resolve())
            self.assertIn("notes/meeting_notes.txt", paths)
            self.assertIn("photo.jpg", paths)
            self.assertNotIn(".git/config", paths)
            self.assertEqual(analysis.summary["total_files"], 2)
            self.assertEqual(analysis.summary["categories"]["document"], 1)
            self.assertEqual(analysis.summary["categories"]["image"], 1)

    def test_extracts_text_preview_and_stale_signal(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            old_file = root / "old_invoice.txt"
            old_file.write_text("Invoice total: 1200 RMB. Paid by finance.", encoding="utf-8")
            old_time = time.time() - 240 * 24 * 60 * 60
            os.utime(old_file, (old_time, old_time))

            item = scan_directory(root, stale_days=180).files[0]

            self.assertEqual(item.category, "document")
            self.assertIn("Invoice total", item.content_preview)
            self.assertIn("stale", item.signals)
            self.assertTrue(item.sha256)

    def test_stale_signal_uses_modified_time_not_recent_access_time(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            old_archive = root / "old_backup.zip"
            old_archive.write_bytes(b"PK\x03\x04old archive")
            old_time = time.time() - 365 * 24 * 60 * 60
            os.utime(old_archive, (time.time(), old_time))

            item = scan_directory(root, stale_days=180).files[0]

            self.assertIn("stale", item.signals)

    def test_extracts_ocr_preview_for_images_when_enabled(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            image = root / "receipt_photo.png"
            image.write_bytes(b"\x89PNG\r\nfake")

            analysis = scan_directory(
                root,
                enable_ocr=True,
                ocr_text_extractor=lambda path: "Invoice total 88 RMB from screenshot",
            )
            item = analysis.files[0]

            self.assertEqual(item.category, "image")
            self.assertIn("Invoice total", item.content_preview)
            self.assertIn("ocr", item.signals)
            self.assertEqual(analysis.summary["ocr_files"], 1)

    def test_skips_large_generated_project_directories_by_default(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "Library").mkdir()
            (root / "Logs").mkdir()
            (root / "Assets").mkdir()
            (root / "Library" / "cache.txt").write_text("generated cache", encoding="utf-8")
            (root / "Logs" / "editor.log").write_text("generated log", encoding="utf-8")
            (root / "Assets" / "scene_notes.txt").write_text("real project note", encoding="utf-8")

            analysis = scan_directory(root)

            paths = {item.relative_path for item in analysis.files}
            self.assertIn("Assets/scene_notes.txt", paths)
            self.assertNotIn("Library/cache.txt", paths)
            self.assertNotIn("Logs/editor.log", paths)
            self.assertIn("Library", analysis.summary["skipped_dirs"])
            self.assertIn("Logs", analysis.summary["skipped_dirs"])

    def test_limits_scan_size_and_reports_truncation(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for index in range(5):
                (root / f"file_{index}.txt").write_text(f"note {index}", encoding="utf-8")

            analysis = scan_directory(root, max_files=3)

            self.assertEqual(analysis.summary["total_files"], 3)
            self.assertTrue(analysis.summary["truncated"])
            self.assertEqual(analysis.summary["max_files"], 3)


if __name__ == "__main__":
    unittest.main()
