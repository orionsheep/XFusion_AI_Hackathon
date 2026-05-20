# LLM RAG NotebookLM Benchmark Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Make the LLM visibly participate in grounded QA when enabled, repair retrieval regressions that lowered benchmark score, and add NotebookLM-inspired but original product improvements for hackathon judging.

**Architecture:** Keep the current custom FastAPI + SQLite + React pipeline as the benchmark-stable core. Use deterministic retrieval and answer selection as the default scoring path, expose optional LLM synthesis for grounded QA, and add source/trace/insight UI so the system feels like an enterprise NotebookLM without wrapping a third-party product.

**Tech Stack:** Python/FastAPI/SQLite/pytest backend, React/Vite frontend, official OpenAI-compatible model endpoint, local official benchmark evaluator.

---

### Task 1: LLM Invocation State

**Files:**
- Modify: `backend/app/services/workspace.py`
- Modify: `frontend/src/App.jsx`
- Test: `tests/test_workspace_service.py`
- Test: `tests/test_frontend_localization.py`
- Test: `tests/test_frontend_security.py`

**Steps:**
1. Write tests that QA returns a machine-readable LLM state for `disabled`, `missing_api_key`, `skipped_no_evidence`, `called`, and `fallback`.
2. Implement `llmStatus` and `llmReason` in `answer_question()` without exposing the API key.
3. Default the frontend LLM toggle to on only when `/api/models` says a server key is configured and the user has not already chosen a preference.
4. Display the LLM chain state in the answer card.
5. Run targeted backend and frontend source tests.

### Task 2: Benchmark-Safe Retrieval Repair

**Files:**
- Modify: `backend/app/services/semantic.py`
- Modify: `backend/app/services/workspace.py`
- Test: `tests/test_semantic_search.py`
- Test: `tests/test_workspace_service.py`

**Steps:**
1. Add regression tests for false semantic/fact dominance: generic Chinese n-gram overlap must not outrank exact page evidence, and single-choice scoring must prefer an option tied to the question relation.
2. Remove broad Chinese n-gram semantic scoring and keep only synonym/entity semantic boosts.
3. Restrict candidate prefiltering to real entities or synonym expansions; generic Chinese phrase questions should fall back to full ranking.
4. Remove semantic boosts from numeric fact rows so facts help precise numeric questions without dominating unrelated choices.
5. Add relation-aware choice scoring for patterns like `28次面向员工` versus `9次面向合作伙伴`.
6. Run targeted workspace and semantic tests.

### Task 3: Optional LLM Benchmark Path

**Files:**
- Modify: `backend/app/main.py`
- Modify: `frontend/src/api.js`
- Modify: `frontend/src/App.jsx`
- Test: `tests/test_api_routes.py`

**Steps:**
1. Add a `use_llm` flag to sample benchmark filling, defaulting to false.
2. When enabled, inject server-side LLM config into copied benchmark tasks.
3. Add UI copy that distinguishes deterministic benchmark mode from optional LLM synthesis mode.
4. Keep API keys server-side only.
5. Run API route tests.

### Task 4: NotebookLM-Inspired Innovation Layer

**Files:**
- Modify: `backend/app/services/workspace.py`
- Modify: `backend/app/main.py`
- Modify: `frontend/src/App.jsx`
- Modify: `frontend/src/styles.css`
- Test: `tests/test_workspace_service.py`

**Steps:**
1. Add a lightweight `insight_pack()` service that returns corpus summary metrics, source-type coverage, suggested questions, and evidence health without calling external services.
2. Expose it at `/api/insights`.
3. Add a "研读包 / Study Pack" panel in the overview to show document coverage, suggested questions, and retrieval health.
4. This gives judges a NotebookLM-like source workspace while preserving originality and local privacy.
5. Run frontend build and relevant tests.

### Task 5: Full Verification And Benchmark Gate

**Files:**
- Use: `storage/hidden_eval/multimodal_app.db`
- Write: `storage/hidden_eval/ralph_submission.json`
- Write: `storage/hidden_eval/ralph_report.json`
- Update: `docs/benchmark-results-2026-05-17.md`

**Steps:**
1. Run `python -m pytest tests -v`.
2. Run `npm --prefix frontend run build`.
3. Run `git diff --check`.
4. Generate a fresh submission from the existing indexed DB.
5. Run the official evaluator and compare against `52.9530`.
6. If score is below the prior best, continue fixing retrieval before pushing.
