# LLM Grounded QA Implementation Plan

**Goal:** Add competition-model API integration so users can choose a model and ask LLM-grounded questions over retrieved PPT/PDF evidence.

**Architecture:** Keep the current local deterministic retriever as the evidence layer. Add an OpenAI-compatible chat client that receives only the question, options, and top evidence snippets, then returns a grounded answer. The UI stores model endpoint/key locally and sends them only when the user enables LLM answering.

**Tech Stack:** Python/FastAPI/SQLite/httpx backend, React/Vite frontend, pytest.

---

### Task 1: Model Catalog And Config

**Files:**
- Modify: `backend/app/config.py`
- Modify: `backend/app/main.py`
- Test: `tests/test_config.py`
- Test: `tests/test_api_routes.py`

**Steps:**
1. Write a failing test that settings expose the hackathon base URL and model catalog.
2. Write a failing API test for `GET /api/models`, ensuring API keys are not returned.
3. Add model catalog defaults from the API guide.
4. Add `/api/models`.
5. Run the focused tests.

### Task 2: OpenAI-Compatible LLM Client

**Files:**
- Create: `backend/app/services/llm.py`
- Test: `tests/test_llm_service.py`

**Steps:**
1. Write a failing test for building a chat-completions request with `Authorization: Bearer ...`.
2. Write a failing test for parsing both normal JSON and SSE-style streaming chunks.
3. Implement the minimal `OpenAICompatibleClient`.
4. Run the focused tests.

### Task 3: Grounded QA Integration

**Files:**
- Modify: `backend/app/services/workspace.py`
- Test: `tests/test_workspace_service.py`

**Steps:**
1. Write a failing test that `answer_question(..., llm.enabled=true)` uses evidence and returns an LLM answer.
2. Write a failing test that LLM errors fall back to deterministic answers with metadata.
3. Inject the LLM client into `WorkspaceService`.
4. Add prompt construction with evidence citations and strict grounding instructions.
5. Run workspace tests.

### Task 4: UI Model Controls

**Files:**
- Modify: `frontend/src/api.js`
- Modify: `frontend/src/App.jsx`
- Modify: `frontend/src/styles.css`

**Steps:**
1. Add `api.models()`.
2. Add state for model endpoint, API key, model, and LLM-enabled toggle.
3. Add compact model controls to QA and Settings.
4. Send `llm` config with `/api/qa` only when enabled.
5. Render answer mode, model name, and fallback/error metadata.
6. Run frontend build.

### Task 5: Verification And Push

**Files:**
- Use all touched files.

**Steps:**
1. Run `python -m pytest tests -v`.
2. Run `npm --prefix frontend run build`.
3. Restart backend if localhost is running without reload.
4. Commit and push to `feature/mvp-skeleton`.
