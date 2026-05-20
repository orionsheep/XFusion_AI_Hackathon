from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from tests.helpers import SRC  # noqa: F401

from safefile_agent.cli import main
from safefile_agent.models import DirectoryAnalysis


class CliTests(unittest.TestCase):
    def test_cli_analyze_plan_apply_undo_flow(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "messy"
            root.mkdir()
            (root / "invoice.txt").write_text("invoice from supplier", encoding="utf-8")
            analysis_path = Path(tmp) / "analysis.json"
            plan_path = Path(tmp) / "plan.json"

            self.assertEqual(main(["analyze", str(root), "--output", str(analysis_path)]), 0)
            self.assertTrue(analysis_path.exists())
            analysis_data = json.loads(analysis_path.read_text(encoding="utf-8"))
            self.assertEqual(analysis_data["summary"]["total_files"], 1)

            self.assertEqual(main(["plan", str(root), "--output", str(plan_path)]), 0)
            self.assertTrue(plan_path.exists())

            self.assertEqual(main(["apply", str(root), "--plan", str(plan_path), "--yes"]), 0)
            self.assertFalse((root / "invoice.txt").exists())
            self.assertTrue((root / "文档" / "财务" / "invoice.txt").exists())

            runs = sorted((root / ".safefile_agent" / "runs").glob("*.json"))
            self.assertTrue(runs)
            self.assertEqual(main(["undo", str(root), "--run-id", runs[-1].stem]), 0)
            self.assertTrue((root / "invoice.txt").exists())

    def test_cli_web_command_starts_web_server(self) -> None:
        with patch("safefile_agent.cli.serve_web") as serve_web:
            self.assertEqual(main(["web", "--host", "127.0.0.1", "--port", "9001"]), 0)

        serve_web.assert_called_once_with("127.0.0.1", 9001, auth_token=None)

    def test_cli_analyze_forwards_ocr_flag(self) -> None:
        with tempfile.TemporaryDirectory() as tmp, patch("safefile_agent.cli.scan_directory") as scan_directory:
            root = Path(tmp) / "messy"
            root.mkdir()
            output = Path(tmp) / "analysis.json"
            scan_directory.return_value = DirectoryAnalysis(root=root, files=[], summary={"total_files": 0})

            self.assertEqual(main(["analyze", str(root), "--output", str(output), "--ocr"]), 0)

        scan_directory.assert_called_once_with(str(root), enable_ocr=True)


if __name__ == "__main__":
    unittest.main()
