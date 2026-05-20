"""Lightweight memory-agent prototype for AI Hackathon 2026 Task 4.

The package keeps the heuristic path dependency-free so that it can run in a
clean Python 3.10+ environment.  It contains a small memory store,
deterministic retrieval, conflict-aware parsing helpers, and a Hermes
API-backed solver.  Official generation paths never read reference answer
files; answer files are only consumed by the external benchmark scorer.
"""

from .models import Question, MemoryHit, AnswerTrace
from .memory_store import MemoryStore
from .solver import HybridMemorySolver

__all__ = ["Question", "MemoryHit", "AnswerTrace", "MemoryStore", "HybridMemorySolver"]
