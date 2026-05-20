# PPT Structured QA Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build a hackathon-ready PPT/PPTX/PDF structured retrieval and QA prototype that can ingest 100+ enterprise documents, answer benchmark JSON tasks automatically, and support a convincing Web demo with page-level evidence.

**Architecture:** Use a document-to-page canonical pipeline: convert every PDF/PPT/PPTX page or slide into text blocks, tables, rendered images, visual captions, and metadata; index those records with hybrid sparse+dense retrieval; answer each question through type-specific constrained reasoning. Keep batch JSON generation and the Web UI on the same backend so the demo and benchmark use identical logic.

**Tech Stack:** Python 3.11+, FastAPI, SQLite/SQLite FTS5, FAISS or Qdrant, PyMuPDF, LibreOffice headless, python-pptx, OCR/VLM extraction, OpenAI-compatible LLM API, React/Vite frontend, benchmark CLI from `benchmark/ppt_benchmark_evaluator`.

---

## Context Read From The赛题 Files

Read scope:
- `赛题5文档.docx`: task target, timeline, deliverables, rules, scoring table.
- Root `README.md`, `dataset/README.md`, `json/README.md`, `benchmark/README.md`.
- `question_set.json`, `answer_set.json`, submission samples.
- Benchmark implementation: `cli.py`, `evaluator.py`, `metrics.py`, `llm_judge.py`, `normalize.py`, `llm_judge_config.json`.
- Dataset document inventory: 10 source files, including 5 PDF, 3 PPTX, 2 legacy PPT.

Key constraints:
- Final materials must be under `赛题5提交材料/`: runnable prototype/source, JSON result file, demo recording, technical document.
- Complete dataset is released after contacting judges; from that moment there is a 2-hour submission window.
- The system must support PPT, PPTX, PDF; dynamic add/delete/update; natural-language retrieval and QA; page-level evidence and previews.
- Scoring combines objective benchmark and subjective review. Objective benchmark in the provided sample effectively emphasizes management, QA, performance, and stability because `answer_set.json` has no `goldEvidence`.

Benchmark implications:
- `single_choice`: exact option letter.
- `multiple_choice`: exact set dominates; partial F1 gives only 30% of answer score.
- `true_false`: only `✅` and `❌` are recognized.
- `short_answer`: exact/accepted/regex/char-F1. Preserve units and wording.
- `open_ended`: if LLM judge is disabled and no key points exist, local fallback uses char-F1 against reference; if judge is enabled, factual coverage and no hallucination matter.
- `management` requires every task to have answer, `evidence`, `status`, and `latencyMs`.
- `performance` uses submitted `latencyMs`; record measured cache-backed latency, and make the batch path fast.

Dataset observations:
- Questions are often generated from dense report slides, tables, numeric dashboards, timelines, and comparison matrices.
- PPTX files expose slide text cleanly through OpenXML, but legacy `.ppt` needs conversion to PPTX/PDF before extraction.
- PDF text extraction works for the sample PDFs, but chart/table semantics still need rendered-page VLM captions.

## Brainstorming Decision

### Approach A: Text-Only RAG

Parse text from PDF/PPTX, chunk pages, use BM25+dense retrieval, ask an LLM to answer. This is fastest to build, but it misses chart/table/image information and performs poorly on legacy PPT. It is acceptable only as a fallback.

### Approach B: Structured Page RAG With VLM Captions

Normalize every document into page records containing text, tables, OCR, visual captions, rendered thumbnail, and page metadata. Retrieval combines exact keyword/number search with embeddings and option-aware reranking. QA has separate handlers for single choice, multiple choice, true/false, short answer, and open-ended tasks.

Recommendation: use Approach B. It is still buildable in a hackathon, directly matches the benchmark, and gives a strong UI story: every answer is grounded in visible pages.

### Approach C: Full Agentic Multi-Hop System

Let an agent decompose every query, browse pages, call tools, and synthesize answers. This can shine on hard open-ended questions, but it is slower, harder to stabilize, and risky for 1116+ batch tasks.

Use a small slice of Approach C only for open-ended questions after deterministic retrieval has selected evidence.

## System Design

### Data Model

Store documents, pages, blocks, chunks, facts, embeddings, runs, and answers.

Canonical page record:

```json
{
  "doc_id": "original-file-name.pdf",
  "page": 5,
  "kind": "pdf|pptx|ppt",
  "title": "slide/page title",
  "text": "all extracted text in reading order",
  "tables": [{"rows": [["Metric", "Value"]]}],
  "visual_caption": "chart/diagram/table visual interpretation",
  "entities": ["FusionDirector", "OEE", "CoWoS"],
  "numbers": [{"value": "96%", "context": "fault diagnosis accuracy"}],
  "thumbnail_path": "storage/thumbnails/doc/page.png"
}
```

### Retrieval Flow

1. Classify question type and extract required entities, metrics, years, product names, option claims, and expected answer shape.
2. Retrieve candidates from SQLite FTS5/BM25 for exact terms and numbers.
3. Retrieve dense semantic candidates from FAISS/Qdrant.
4. Merge by reciprocal rank fusion.
5. Rerank with a lightweight cross-encoder or LLM prompt using page text plus visual caption.
6. Return top pages and snippets for QA and UI evidence.

### QA Flow By Type

- `single_choice`: score each option independently against retrieved evidence, pick the best supported option. Return `"A"`.
- `multiple_choice`: turn each option into a true/false claim, include every option whose support score exceeds threshold, then run a consistency pass. Return `["A","C"]` sorted.
- `true_false`: retrieve evidence for the whole statement and output only `✅` if supported, otherwise `❌`.
- `short_answer`: use extractive answer first. Prefer exact spans containing units, percentages, dates, model names, counts, and currencies. Use generative answer only if extraction fails.
- `open_ended`: retrieve 5-8 pages, ask LLM to synthesize a structured answer grounded only in evidence. Keep answer concise but complete.

### Demo UI

First screen should be the usable system:
- Left: document library with upload/delete/reindex status.
- Center: search/QA input and batch JSON runner.
- Right: answer with source pages, thumbnails, highlighted snippets, and confidence.
- Export button: filled benchmark JSON.
- Admin panel: index stats, failed pages, batch progress, benchmark score summary.

## Implementation Plan

### Task 1: Project Skeleton And Runtime Config

**Files:**
- Create: `backend/app/main.py`
- Create: `backend/app/config.py`
- Create: `backend/app/__init__.py`
- Create: `backend/requirements.txt`
- Create: `frontend/package.json`
- Create: `frontend/src/App.jsx`
- Create: `frontend/src/main.jsx`
- Create: `frontend/src/styles.css`
- Create: `storage/.gitkeep`
- Create: `tests/test_config.py`

**Step 1: Write the failing test**

```python
from backend.app.config import Settings

def test_settings_has_storage_and_model_defaults():
    settings = Settings()
    assert settings.storage_dir.endswith("storage")
    assert settings.embedding_model
    assert settings.llm_model
```

**Step 2: Run test to verify it fails**

Run: `pytest tests/test_config.py -v`

Expected: FAIL because `backend.app.config` does not exist.

**Step 3: Implement minimal config and API app**

Create `Settings` with storage paths, LLM endpoint/key/model, embedding endpoint/model, retrieval limits, and batch concurrency. Add `/health` returning `{"status":"ok"}`.

**Step 4: Run test**

Run: `pytest tests/test_config.py -v`

Expected: PASS.

**Step 5: Commit**

```bash
git add backend frontend storage tests
git commit -m "chore: scaffold ppt qa prototype"
```

### Task 2: SQLite Schema And Repository Layer

**Files:**
- Create: `backend/app/db.py`
- Create: `backend/app/models.py`
- Create: `backend/app/repositories.py`
- Create: `backend/app/schema.sql`
- Test: `tests/test_db_schema.py`

**Step 1: Write failing tests**

```python
from backend.app.db import init_db, connect

def test_schema_creates_core_tables(tmp_path):
    db_path = tmp_path / "app.db"
    init_db(db_path)
    conn = connect(db_path)
    tables = {r[0] for r in conn.execute("select name from sqlite_master where type='table'")}
    assert {"documents", "pages", "chunks", "facts", "answers", "runs"}.issubset(tables)
```

**Step 2: Run test**

Run: `pytest tests/test_db_schema.py -v`

Expected: FAIL.

**Step 3: Implement schema**

Tables:
- `documents(id, filename, path, sha256, kind, status, created_at, updated_at)`
- `pages(id, doc_id, page_no, title, text, visual_caption, thumbnail_path, raw_json)`
- `chunks(id, page_id, chunk_text, token_count, embedding_id)`
- `facts(id, page_id, subject, predicate, value, unit, context)`
- `answers(run_id, task_id, question_type, answer_json, evidence_json, confidence, latency_ms, status)`
- `runs(id, corpus_id, question_set_path, output_path, started_at, finished_at)`

Add SQLite FTS5 virtual table over page/chunk text.

**Step 4: Run test**

Run: `pytest tests/test_db_schema.py -v`

Expected: PASS.

**Step 5: Commit**

```bash
git add backend/app/db.py backend/app/models.py backend/app/repositories.py backend/app/schema.sql tests/test_db_schema.py
git commit -m "feat: add storage schema"
```

### Task 3: Document Normalization And Parsing

**Files:**
- Create: `backend/app/ingest/converter.py`
- Create: `backend/app/ingest/pdf_parser.py`
- Create: `backend/app/ingest/pptx_parser.py`
- Create: `backend/app/ingest/legacy_ppt.py`
- Create: `backend/app/ingest/pipeline.py`
- Test: `tests/test_ingest_pipeline.py`

**Step 1: Write failing parser tests**

Use files from `dataset/documents/`. Test that:
- PDF parser returns page count and non-empty text for product handbook/iBMC PDFs.
- PPTX parser returns 30 slides for sample PPTX files.
- Legacy PPT handler calls LibreOffice conversion path or marks a structured conversion error.

**Step 2: Run test**

Run: `pytest tests/test_ingest_pipeline.py -v`

Expected: FAIL.

**Step 3: Implement extraction**

Implementation details:
- PDF: PyMuPDF for text, blocks, page render, table-like block preservation.
- PPTX: python-pptx for shapes/tables/notes; fallback to direct OpenXML text extraction.
- PPT: LibreOffice headless conversion to PPTX or PDF, then route through PPTX/PDF parser.
- Render all pages/slides to PNG thumbnails for UI and VLM.
- Build page records with `doc_id`, `page`, `title`, `text`, `tables`, `thumbnail_path`.

**Step 4: Run test**

Run: `pytest tests/test_ingest_pipeline.py -v`

Expected: PASS for PDF/PPTX; PPT either converted or returns actionable conversion error.

**Step 5: Commit**

```bash
git add backend/app/ingest tests/test_ingest_pipeline.py
git commit -m "feat: normalize documents into pages"
```

### Task 4: Visual Caption And Fact Extraction

**Files:**
- Create: `backend/app/vision/client.py`
- Create: `backend/app/vision/prompts.py`
- Create: `backend/app/extract/facts.py`
- Test: `tests/test_fact_extraction.py`

**Step 1: Write failing tests**

```python
from backend.app.extract.facts import extract_numeric_facts

def test_extract_numeric_facts_preserves_units():
    facts = extract_numeric_facts("故障诊断准确率高达96%，部署效率提升10倍")
    assert ("故障诊断准确率", "96%") in {(f.subject, f.value) for f in facts}
    assert any(f.value == "10倍" for f in facts)
```

**Step 2: Run test**

Run: `pytest tests/test_fact_extraction.py -v`

Expected: FAIL.

**Step 3: Implement extraction**

Add:
- Regex facts for percentages, currencies, years, capacities, ratios, units.
- Entity capture for product names, report names, org names, metric names.
- VLM caption prompt that asks for chart values, table rows, axis labels, legend meanings, and page title.
- Cache visual captions by image hash.

**Step 4: Run test**

Run: `pytest tests/test_fact_extraction.py -v`

Expected: PASS.

**Step 5: Commit**

```bash
git add backend/app/vision backend/app/extract tests/test_fact_extraction.py
git commit -m "feat: extract visual captions and facts"
```

### Task 5: Hybrid Index

**Files:**
- Create: `backend/app/indexing/fts.py`
- Create: `backend/app/indexing/vector.py`
- Create: `backend/app/indexing/builder.py`
- Test: `tests/test_indexing.py`

**Step 1: Write failing tests**

Test that a page containing `FusionDirector` and `96%` is retrieved by keyword and numeric query.

**Step 2: Run test**

Run: `pytest tests/test_indexing.py -v`

Expected: FAIL.

**Step 3: Implement index**

Add:
- SQLite FTS5 page/chunk index.
- Dense embedding index via FAISS or Qdrant.
- Page-level and paragraph-level chunks.
- Rebuild and incremental update commands.

**Step 4: Run test**

Run: `pytest tests/test_indexing.py -v`

Expected: PASS.

**Step 5: Commit**

```bash
git add backend/app/indexing tests/test_indexing.py
git commit -m "feat: build hybrid retrieval index"
```

### Task 6: Retrieval And Reranking

**Files:**
- Create: `backend/app/retrieval/query.py`
- Create: `backend/app/retrieval/hybrid.py`
- Create: `backend/app/retrieval/rerank.py`
- Test: `tests/test_retrieval.py`

**Step 1: Write failing tests**

```python
def test_option_query_retrieves_exact_numeric_page(sample_index):
    hits = sample_index.search("FusionDirector的故障诊断准确率是多少？")
    assert hits[0].page_text.find("96%") >= 0
```

**Step 2: Run test**

Run: `pytest tests/test_retrieval.py -v`

Expected: FAIL.

**Step 3: Implement retrieval**

Use:
- Query entity/number extraction.
- BM25/FTS candidates.
- Dense semantic candidates.
- Fact table lookup for numbers.
- RRF merge.
- Reranker prompt or local scorer using exact entity/number overlap.

**Step 4: Run test**

Run: `pytest tests/test_retrieval.py -v`

Expected: PASS.

**Step 5: Commit**

```bash
git add backend/app/retrieval tests/test_retrieval.py
git commit -m "feat: add hybrid retrieval"
```

### Task 7: Type-Specific QA Engine

**Files:**
- Create: `backend/app/qa/base.py`
- Create: `backend/app/qa/choice.py`
- Create: `backend/app/qa/short_answer.py`
- Create: `backend/app/qa/open_answer.py`
- Create: `backend/app/qa/service.py`
- Test: `tests/test_qa_types.py`

**Step 1: Write failing tests**

Test:
- Single choice returns one letter.
- Multiple choice returns sorted letters.
- True/false returns only `✅` or `❌`.
- Short answer keeps unit.
- Open answer cites evidence.

**Step 2: Run test**

Run: `pytest tests/test_qa_types.py -v`

Expected: FAIL.

**Step 3: Implement QA handlers**

Prompts must:
- Prohibit outside knowledge.
- Include evidence page text/caption only.
- Force JSON output.
- For options, ask the model to classify each option as supported/refuted/unknown with evidence.
- For short answer, prefer exact source span.

**Step 4: Run test**

Run: `pytest tests/test_qa_types.py -v`

Expected: PASS.

**Step 5: Commit**

```bash
git add backend/app/qa tests/test_qa_types.py
git commit -m "feat: answer benchmark question types"
```

### Task 8: Benchmark Batch Runner

**Files:**
- Create: `backend/app/benchmark_runner.py`
- Create: `backend/app/json_io.py`
- Create: `backend/app/api/routes.py`
- Test: `tests/test_benchmark_runner.py`

**Step 1: Write failing test**

Load `json/submission_sample_before.json`, run two sample tasks through a fake QA service, and assert output preserves original task structure with filled `modelAnswer`, `evidence`, `confidence`, `status`, `latencyMs`.

**Step 2: Run test**

Run: `pytest tests/test_benchmark_runner.py -v`

Expected: FAIL.

**Step 3: Implement runner**

Add:
- `POST /documents`
- `DELETE /documents/{id}`
- `POST /index/rebuild`
- `POST /benchmark/run`
- `GET /benchmark/runs/{id}`
- `GET /benchmark/runs/{id}/download`

Batch behavior:
- Process questions concurrently with bounded worker pool.
- Cache per question hash plus corpus hash.
- Always output schema-valid tasks.
- Store measured latency for each answer.
- Mark hard failures as `status: "failed"` only if all retries fail; otherwise output best-effort answer.

**Step 4: Run test**

Run: `pytest tests/test_benchmark_runner.py -v`

Expected: PASS.

**Step 5: Commit**

```bash
git add backend/app/benchmark_runner.py backend/app/json_io.py backend/app/api tests/test_benchmark_runner.py
git commit -m "feat: generate filled benchmark json"
```

### Task 9: Web Prototype

**Files:**
- Modify: `frontend/src/App.jsx`
- Create: `frontend/src/api.js`
- Create: `frontend/src/components/DocumentLibrary.jsx`
- Create: `frontend/src/components/SearchPanel.jsx`
- Create: `frontend/src/components/AnswerPanel.jsx`
- Create: `frontend/src/components/BenchmarkPanel.jsx`
- Modify: `frontend/src/styles.css`

**Step 1: Implement UI skeleton**

No landing page. First screen is the operational console.

**Step 2: Wire API**

Connect upload, rebuild index, ask question, run benchmark, download JSON.

**Step 3: Add evidence preview**

Show page thumbnail, doc name, page number, quote, and visual caption.

**Step 4: Run frontend**

Run: `npm --prefix frontend install`

Run: `npm --prefix frontend run dev`

Expected: Vite serves the app and the console renders without layout overlap.

**Step 5: Commit**

```bash
git add frontend
git commit -m "feat: add document qa web console"
```

### Task 10: Benchmark Regression Loop

**Files:**
- Create: `scripts/run_sample_benchmark.ps1`
- Create: `scripts/fill_sample_questions.py`
- Create: `docs/benchmark-notes.md`

**Step 1: Generate sample submission**

Run:

```bash
python scripts/fill_sample_questions.py --questions "json/question_set.json" --output "outputs/sample_submission.json"
```

Expected: `outputs/sample_submission.json` has 1116 filled tasks.

**Step 2: Run official benchmark**

Run:

```bash
cd benchmark
python -m ppt_benchmark_evaluator.cli --gold ../json/answer_set.json --submission ../outputs/sample_submission.json --output ../outputs/sample_report.json --no-progress
```

Expected: report includes `normalizedScore`, `moduleScores`, and item-level failures.

**Step 3: Analyze weak items**

Group failures by question type and missing entity/number. Fix prompts/retrieval thresholds before adding new features.

**Step 4: Commit**

```bash
git add scripts docs/benchmark-notes.md outputs/.gitkeep
git commit -m "test: add benchmark regression loop"
```

### Task 11: Submission Packaging

**Files:**
- Create: `赛题5提交材料/技术说明文档/技术说明.md`
- Create: `赛题5提交材料/JSON结果文件/.gitkeep`
- Create: `赛题5提交材料/可运行的软件原型系统/README.md`
- Create: `赛题5提交材料/系统演示录屏/录屏说明.md`
- Create: `scripts/package_submission.ps1`

**Step 1: Create technical document**

Include:
- Architecture diagram.
- Ingestion/indexing/QA flow.
- Multi-modal extraction method.
- Benchmark output format.
- Known limitations and full-dataset 2-hour procedure.

**Step 2: Package runnable prototype**

Include source, minimal demo data, `.env.example`, and run commands.

**Step 3: Package JSON**

Copy final filled question set to `赛题5提交材料/JSON结果文件/final_submission.json`.

**Step 4: Package recording**

Place demo recording in `赛题5提交材料/系统演示录屏/`.

**Step 5: Commit**

```bash
git add "赛题5提交材料" scripts/package_submission.ps1
git commit -m "docs: prepare hackathon submission package"
```

## Full Dataset 2-Hour Operating Playbook

1. Contact judge and download full dataset immediately.
2. Put documents under `data/full/documents` and question JSON under `data/full/question_set.json`.
3. Start backend and frontend.
4. Run document ingestion with conversion enabled.
5. Watch failed pages; manually re-run only failed legacy PPT conversions.
6. Run batch benchmark answering.
7. Run official benchmark locally if answer set is provided.
8. Inspect low-confidence or failed answers by type.
9. Re-run only failed/low-confidence questions after prompt or retrieval threshold changes.
10. Export final JSON.
11. Record demo: upload/reindex, search with page preview, QA with evidence, batch export, benchmark report.
12. Package `赛题5提交材料` and submit before the 2-hour window ends.

## Highest-ROI Tuning Order

1. Schema validity and 100% answered coverage.
2. Choice and true/false option entailment.
3. Short-answer exact span extraction with unit preservation.
4. Numeric/table/chart extraction.
5. Open-ended synthesis.
6. UI polish and technical-document clarity.

## Risks And Mitigations

- Legacy `.ppt` extraction fails: require LibreOffice headless conversion; keep a manual conversion fallback and log failed files early.
- VLM/API latency is too high: run visual captions once at ingestion and cache by image hash; batch QA uses cached page captions.
- Dense retrieval misses exact facts: always combine FTS5, numeric fact lookup, and entity overlap scoring.
- Multiple choice over-selects: classify each option independently, then run a final consistency pass with the original question and top evidence.
- Open-ended answers are too verbose: cap answer length, require bullet/numbered structure only when useful, and forbid unsupported claims.
- Full dataset exceeds 2-hour window: pre-test the pipeline on sample data, parallelize ingestion, cache conversions, and avoid reprocessing unchanged documents.

