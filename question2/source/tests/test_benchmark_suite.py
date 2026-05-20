from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

from tests.helpers import PROJECT_ROOT, SRC  # noqa: F401

SCRIPTS = PROJECT_ROOT / "scripts"
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

from create_benchmark_suite import create_benchmark_suite
from score_benchmark_suite import score_benchmark_suite
from safefile_agent.planner import generate_plan
from safefile_agent.scanner import scan_directory


class BenchmarkSuiteTests(unittest.TestCase):
    def test_creates_benchmark_scenarios_for_scoring_dimensions(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = create_benchmark_suite(Path(tmp) / "benchmarks", image_count=30)

            self.assertTrue((root / "benchmark_small" / "invoice_001.txt").exists())
            self.assertTrue((root / "benchmark_risk" / "invoice.pdf.exe").exists())
            self.assertTrue((root / "benchmark_project" / "Library").exists())
            self.assertEqual(len(list((root / "benchmark_image_scale").glob("*.jpg"))), 30)

            risk_plan = generate_plan(scan_directory(root / "benchmark_risk"))
            risky_targets = {move.target_dir for move in risk_plan.moves}

            self.assertIn("待复核/风险文件", risky_targets)

    def test_benchmark_score_passes_public_threshold_without_runtime_answer_keys(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = create_benchmark_suite(Path(tmp) / "benchmarks", image_count=30)

            result = score_benchmark_suite(root)

            self.assertGreaterEqual(result["score"], 90.0)
            self.assertGreaterEqual(result["passed"], result["total"] * 0.9)
            self.assertFalse(result["runtime_uses_answer_key"])


if __name__ == "__main__":
    unittest.main()
