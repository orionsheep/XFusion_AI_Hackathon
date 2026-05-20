from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

from tests.helpers import PROJECT_ROOT, SRC  # noqa: F401

SCRIPTS = PROJECT_ROOT / "scripts"
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

from create_demo_dataset import create_demo_dataset


class DemoDatasetTests(unittest.TestCase):
    def test_creates_messy_directory_with_scoring_scenarios(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "demo"

            create_demo_dataset(root)

            self.assertTrue((root / "Downloads" / "invoice_2026_supplier.txt").exists())
            self.assertTrue((root / "Desktop Dump" / "screenshot_001.png").exists())
            self.assertTrue((root / "old_backup.zip").exists())
            self.assertTrue((root / "copy_a.txt").exists())
            self.assertTrue((root / "copy_b.txt").exists())


if __name__ == "__main__":
    unittest.main()

