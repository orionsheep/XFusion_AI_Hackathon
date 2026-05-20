from __future__ import annotations

import tempfile
import unittest
from pathlib import Path
import json

from tests.helpers import SRC  # noqa: F401

from safefile_agent.models import MoveProposal
from safefile_agent.profile import RouteMemory, UserProfile


class ProfileTests(unittest.TestCase):
    def test_profile_learns_keyword_route_from_accepted_move(self) -> None:
        profile = UserProfile()
        move = MoveProposal("tax_invoice_2026.pdf", "Documents/Finance", "tax_invoice_2026.pdf", "finance", 0.91, "safe", ["invoice keyword"])

        profile.learn_from_acceptance(move)

        self.assertEqual(profile.keyword_routes["invoice"], "Documents/Finance")

    def test_profile_round_trips_as_json(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "profile.json"
            UserProfile(
                keyword_routes={"invoice": "Documents/Finance"},
                route_memories={
                    "invoice": RouteMemory(
                        keyword="invoice",
                        target_dir="Documents/Finance",
                        confidence=0.91,
                        accepted_count=2,
                        rejected_count=1,
                        last_source="tax_invoice_2026.pdf",
                    )
                },
            ).save(path)

            loaded = UserProfile.load(path)

            self.assertEqual(loaded.keyword_routes, {"invoice": "Documents/Finance"})
            self.assertEqual(loaded.route_memories["invoice"].accepted_count, 2)
            self.assertEqual(loaded.route_memories["invoice"].rejected_count, 1)
            self.assertEqual(loaded.route_memories["invoice"].last_source, "tax_invoice_2026.pdf")

    def test_legacy_keyword_routes_load_as_structured_memories(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "profile.json"
            path.write_text(
                json.dumps({"keyword_routes": {"invoice": "Documents/Finance"}}),
                encoding="utf-8",
            )

            loaded = UserProfile.load(path)

            self.assertEqual(loaded.keyword_routes, {"invoice": "Documents/Finance"})
            self.assertEqual(loaded.route_memories["invoice"].target_dir, "Documents/Finance")
            self.assertGreaterEqual(loaded.route_memories["invoice"].accepted_count, 1)

    def test_learning_reinforces_route_memory(self) -> None:
        profile = UserProfile()
        move = MoveProposal("tax_invoice_2026.pdf", "Documents/Finance", "tax_invoice_2026.pdf", "finance", 0.91, "safe", ["invoice keyword"])

        profile.learn_from_acceptance(move)
        first_confidence = profile.route_memories["invoice"].confidence
        profile.learn_from_acceptance(move)

        memory = profile.route_memories["invoice"]
        self.assertEqual(memory.accepted_count, 2)
        self.assertGreater(memory.confidence, first_confidence)
        self.assertEqual(memory.last_source, "tax_invoice_2026.pdf")
        self.assertEqual(profile.keyword_routes["invoice"], "Documents/Finance")


if __name__ == "__main__":
    unittest.main()
