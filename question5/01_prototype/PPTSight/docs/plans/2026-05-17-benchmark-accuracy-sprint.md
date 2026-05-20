# Benchmark Accuracy Sprint Implementation Plan

> **Workflow:** Use `superpowers:executing-plans` to implement this plan task-by-task.

**Goal:** Improve hidden-answer benchmark score by adding legacy PPT fallback parsing, option-aware choice scoring, and better short-answer extraction.

**Architecture:** Keep the current local-only pipeline. Extend ingestion so `.ppt` can yield useful text without LibreOffice, then improve `WorkspaceService` answer selection with deterministic, testable scoring before running the official evaluator.

**Tech Stack:** Python/FastAPI/SQLite backend, pytest, Vite React frontend.

---

### Task 1: Legacy PPT Fallback

**Files:**
- Modify: `backend/app/ingest/pipeline.py`
- Create: `backend/app/ingest/ppt_binary_parser.py`
- Test: `tests/test_ingest_pipeline.py`

**Steps:**
1. Write a failing test that a minimal binary `.ppt` containing readable UTF-16/ASCII strings returns at least one `PageRecord`.
2. Run the test and confirm it fails because `.ppt` requires LibreOffice.
3. Add fallback extraction for printable strings from OLE/binary content when conversion is unavailable.
4. Run ingest tests.

### Task 2: Choice Question Scoring

**Files:**
- Modify: `backend/app/services/workspace.py`
- Test: `tests/test_workspace_service.py`

**Steps:**
1. Write failing tests for single choice and multiple choice where each option must be checked against evidence independently.
2. Implement option-aware retrieval/claim scoring.
3. Run workspace tests.

### Task 3: Short Answer Extraction

**Files:**
- Modify: `backend/app/services/workspace.py`
- Test: `tests/test_workspace_service.py`

**Steps:**
1. Write failing tests for page-number distraction, unit preservation, and metric-near number selection.
2. Improve candidate extraction and ranking.
3. Run workspace tests.

### Task 4: Hidden Evaluation

**Files:**
- Use: `*/json/question_set.json`, `*/json/answer_set.json`, `*/benchmark/ppt_benchmark_evaluator`
- Output: `storage/hidden_eval/hidden_report.json`

**Steps:**
1. Rebuild a fresh local index from sample documents.
2. Generate answers from answerless `question_set.json`.
3. Score against `answer_set.json` only after generation.
4. Compare normalized score and per-type exact rates against the previous baseline.
