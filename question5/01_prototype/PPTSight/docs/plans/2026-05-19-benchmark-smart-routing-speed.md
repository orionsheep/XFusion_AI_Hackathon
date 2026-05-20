# Benchmark Smart Routing Speed Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Reduce full benchmark generation time while keeping normalized score above the user's floor.

**Architecture:** Keep the existing retrieval-first QA architecture. Add one internal smart-routing layer before LLM calls so confident deterministic answers skip remote inference, while uncertain tasks still use grounded LLM reasoning.

**Tech Stack:** Python FastAPI backend, pytest, React frontend, benchmark CLI script.

---

### Task 1: Smart LLM Routing Tests

**Files:**
- Modify: `E:\赛题5\.worktrees\mvp-skeleton\tests\test_workspace_service.py`

**Step 1: Write failing tests**

Add tests for:
- confident short-answer task with `smartRouting: true` skips fake LLM.
- uncertain single-choice task with `smartRouting: true` still calls fake LLM.

**Step 2: Run tests to verify RED**

Run:
`python -m pytest tests/test_workspace_service.py::test_smart_routing_skips_llm_for_confident_short_answer tests/test_workspace_service.py::test_smart_routing_calls_llm_for_uncertain_choice -q`

Expected: fail because smart routing is not implemented.

### Task 2: Backend Smart Routing

**Files:**
- Modify: `E:\赛题5\.worktrees\mvp-skeleton\backend\app\services\workspace.py`

**Step 1: Implement minimal routing**

Add `smartRouting` to resolved LLM config. Before remote LLM calls, classify deterministic answer confidence:
- skip LLM for confident short answers and high-margin choice answers.
- keep LLM for ambiguous or low-evidence cases.

**Step 2: Run focused tests**

Run:
`python -m pytest tests/test_workspace_service.py::test_smart_routing_skips_llm_for_confident_short_answer tests/test_workspace_service.py::test_smart_routing_calls_llm_for_uncertain_choice -q`

Expected: pass.

### Task 3: Benchmark Defaults

**Files:**
- Modify: `E:\赛题5\.worktrees\mvp-skeleton\scripts\run_benchmark.py`
- Modify: `E:\赛题5\.worktrees\mvp-skeleton\frontend\src\App.jsx`
- Modify: `E:\赛题5\.worktrees\mvp-skeleton\tests\test_frontend_localization.py`

**Step 1: Add bounded benchmark defaults**

Use one smart hybrid mode:
- `smartRouting: true`
- timeout around 8 seconds
- retries `0`
- evidence budget `700`
- CLI `--llm-mode smart` routes non-open-ended tasks through smart routing.

**Step 2: Run focused frontend static tests**

Run:
`python -m pytest tests/test_frontend_localization.py tests/test_frontend_security.py -q`

Expected: pass.

### Task 4: Verification

**Files:**
- No direct edits.

**Step 1: Run backend focused tests**

Run:
`python -m pytest tests/test_workspace_service.py::test_answer_question_uses_llm_when_enabled_and_passes_retrieved_evidence tests/test_workspace_service.py::test_answer_question_falls_back_to_deterministic_answer_when_llm_fails tests/test_workspace_service.py::test_smart_routing_skips_llm_for_confident_short_answer tests/test_workspace_service.py::test_smart_routing_calls_llm_for_uncertain_choice tests/test_frontend_localization.py tests/test_frontend_security.py -q`

**Step 2: Build frontend**

Run:
`npm.cmd run build`

**Step 3: Optional smoke benchmark**

Run a small first-N benchmark without gold-answer-driven implementation decisions to estimate runtime and JSON generation health.
