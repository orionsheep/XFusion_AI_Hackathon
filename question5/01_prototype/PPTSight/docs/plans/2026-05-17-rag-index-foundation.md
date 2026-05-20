# RAG Index Foundation Implementation Plan

**Goal:** Build the local indexing foundation for later embedding and multimodal RAG: chunked evidence units, numeric facts, and chunk-aware search.

**Architecture:** Keep pages as the source of truth, but derive smaller `chunks` and `facts` whenever pages are indexed. Use SQLite FTS5 for chunk search and deterministic fact scoring now; embedding IDs remain a schema hook for a later local or model-gateway embedding layer.

**Tech Stack:** Python/FastAPI/SQLite FTS5, pytest.

---

### Task 1: Chunk And Fact Extraction

**Files:**
- Create: `backend/app/services/rag_index.py`
- Test: `tests/test_rag_index.py`

**Steps:**
1. Write tests for paragraph-aware chunking with overlap.
2. Write tests for numeric fact extraction with value, unit, subject, and context.
3. Implement minimal deterministic extraction.
4. Run focused tests.

### Task 2: Persist Derived Indexes

**Files:**
- Modify: `backend/app/schema.sql`
- Modify: `backend/app/repositories.py`
- Test: `tests/test_db_schema.py`
- Test: `tests/test_workspace_service.py`

**Steps:**
1. Add `chunks_fts` and trigger tests.
2. Add repository persistence for chunks and facts after pages are saved.
3. Test that indexing a document creates chunks and facts.
4. Run focused tests.

### Task 3: Chunk-Aware Search

**Files:**
- Modify: `backend/app/services/workspace.py`
- Test: `tests/test_workspace_service.py`

**Steps:**
1. Write a failing test where chunk/fact evidence beats noisy page-level text.
2. Add chunk and fact candidates to `search`.
3. Merge and rank page/chunk/fact hits with compatible evidence shape.
4. Run focused tests.

### Task 4: Verification And Push

**Files:**
- Use all touched files.

**Steps:**
1. Run `python -m pytest tests -v`.
2. Run `npm --prefix frontend run build`.
3. Commit and push to `feature/mvp-skeleton`.
