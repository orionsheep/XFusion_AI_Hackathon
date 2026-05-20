from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from tests.helpers import SRC  # noqa: F401

from safefile_agent.executor import apply_plan, undo_run
from safefile_agent.models import MoveProposal, OrganizationPlan


class ExecutorTests(unittest.TestCase):
    def test_dry_run_does_not_move_files(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "note.txt").write_text("hello", encoding="utf-8")
            plan = OrganizationPlan(
                root=root,
                moves=[MoveProposal("note.txt", "Documents/Notes", "note.txt", "notes", 0.8, "safe", ["text note"])],
            )

            result = apply_plan(root, plan, confirm=False)

            self.assertFalse(result.executed)
            self.assertTrue((root / "note.txt").exists())
            self.assertFalse((root / "Documents" / "Notes" / "note.txt").exists())

    def test_confirmed_apply_moves_with_conflict_safe_name_and_undo_restores(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "note.txt").write_text("new", encoding="utf-8")
            (root / "Documents" / "Notes").mkdir(parents=True)
            (root / "Documents" / "Notes" / "note.txt").write_text("existing", encoding="utf-8")
            plan = OrganizationPlan(
                root=root,
                moves=[MoveProposal("note.txt", "Documents/Notes", "note.txt", "notes", 0.8, "safe", ["text note"])],
            )

            result = apply_plan(root, plan, confirm=True)

            self.assertTrue(result.executed)
            self.assertFalse((root / "note.txt").exists())
            self.assertTrue((root / "Documents" / "Notes" / "note_1.txt").exists())
            report_json = root / ".safefile_agent" / "reports" / f"{result.run_id}.json"
            report_html = root / ".safefile_agent" / "reports" / f"{result.run_id}.html"
            self.assertTrue(report_json.exists())
            self.assertTrue(report_html.exists())
            report_text = report_html.read_text(encoding="utf-8")
            self.assertIn("Documents/Notes", report_text)
            self.assertIn("note_1.txt", report_text)

            undo_result = undo_run(root, result.run_id)

            self.assertTrue(undo_result.executed)
            self.assertTrue((root / "note.txt").exists())
            self.assertFalse((root / "Documents" / "Notes" / "note_1.txt").exists())
            self.assertEqual((root / "Documents" / "Notes" / "note.txt").read_text(encoding="utf-8"), "existing")


if __name__ == "__main__":
    unittest.main()
