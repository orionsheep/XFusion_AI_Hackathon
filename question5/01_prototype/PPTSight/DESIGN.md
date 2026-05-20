# Design

## Source of truth
- Status: Draft
- Last refreshed: 2026-05-17
- Primary product surfaces: Web console for enterprise PPT/PDF structured retrieval, grounded QA, NotebookLM-style source understanding, and benchmark execution.
- Evidence reviewed: `赛题5文档.docx`, root `README.md`, official dataset/benchmark README files, `frontend/src/App.jsx`, `frontend/src/styles.css`, backend API routes, current RAG/LLM services.

## Brand
- Personality: enterprise-grade, calm, precise, evidence-first, intelligent but not theatrical.
- Trust signals: visible source documents, page numbers, quotes, retrieval trace, model status, local/server credential status, benchmark scores.
- Avoid: marketing landing pages, decorative-only hero sections, vague AI wording, neon dashboard overload, one-note purple/blue styling, UI cards nested inside cards.

## Product goals
- Goals: help users upload PPT/PPTX/PDF, ask natural-language questions, inspect page-level evidence, run benchmark tasks, and understand why an answer was produced.
- Non-goals: do not clone or wrap NotebookLM as a complete third-party service; do not expose API keys in UI; do not make audio/podcast the primary scoring path.
- Success signals: first-time evaluator can upload documents, ask a question, see answer + evidence + page location, run benchmark, export JSON, and explain the architecture in under 5 minutes.

## Personas and jobs
- Primary personas: hackathon judges, enterprise knowledge workers, technical reviewers, team operators running benchmark.
- User jobs: manage document corpus, retrieve facts across PPT/PDF, ask grounded questions, verify source pages, batch-fill official JSON, diagnose wrong answers.
- Key contexts of use: live demo, 2-hour full dataset ingestion window, local/private document processing, scoring review.

## Information architecture
- Primary navigation: Overview, Sources/Documents, Search & QA, Notebook, Benchmark, Settings.
- Core routes/screens:
  - Overview: system health, corpus stats, recent runs, quick actions.
  - Documents: upload/delete/reindex, parse status, document list, per-document summary.
  - Search & QA: query input, model controls, answer, evidence, page preview.
  - Notebook: AI notes, source summary, FAQ, timeline, comparison table, saved insights.
  - Benchmark: import question set, run batch, progress, scores, failure analysis, export JSON.
  - Settings: model provider, selected model, server credential status, language, theme.
- Content hierarchy: answer and evidence must sit above decorative metrics; benchmark score and export must be easy to find during demo.

## Design principles
- Evidence before answer: every answer surface must show source document, page, quote, and confidence.
- Tool-first layout: first viewport is the usable console, not a product landing page.
- NotebookLM familiarity with enterprise rigor: sources on the left, active work in the center, evidence/artifacts on the right.
- Fast diagnosis: when wrong, show retrieval trace, model fallback, missing evidence, and rerun controls.

## Visual language
- Color: light neutral workspace with restrained accent colors. Use blue/indigo for primary actions, teal/green for configured/success states, red only for real errors.
- Typography: clean sans-serif; dense but readable. Large type only for overview headings, not inside tool panels.
- Spacing/layout rhythm: 12/16/24px rhythm, 8px radius, stable panels, no floating nested card stacks.
- Shape/elevation: flat enterprise surface with subtle border/elevation. Individual documents and evidence can be cards; page sections should be unframed bands or grid areas.
- Motion: minimal transitions for tab switches, progress, loading skeletons. Avoid distracting animation during benchmark.
- Iconography: lucide icons for actions and tabs. Use tooltips for less obvious icons.

## Recommended screen layout
- Global header: sticky top bar. Left brand `PPTSight` + subtitle. Center nav tabs. Right language toggle, theme toggle, model/health indicator.
- Overview top band: four compact metrics: documents, pages, indexed chunks/facts, benchmark best score. Next to them place quick actions: upload, load sample, run benchmark.
- Documents screen: left/top toolbar for upload and sample import. Main table/list shows filename, type, page count, parse status, last updated, actions. Right drawer or panel shows selected document summary, detected tables/images, parse warnings.
- Search & QA screen: three-column desktop layout:
  - Left: source filter and search results list.
  - Center: question composer, question type, model toggle/select, ask button, answer card.
  - Right: evidence stack with page preview, quote highlight, source type, score, and retrieval trace.
- Notebook screen: left sources, center generated notes, right artifact tabs. Artifacts include source summary, FAQ, timeline, glossary, comparison table, action items, and saved citations.
- Benchmark screen: top import/run/export controls, middle progress and score cards, bottom failure table by question type with inspect/rerun controls.
- Settings screen: model provider, endpoint, selected model, server credential configured/missing state, theme/language, local privacy note.

## Components
- Existing components to reuse: header/nav, metric cards, document table, evidence list, answer card, model controls, benchmark panel.
- New/changed components:
  - `SourceSidebar`: document filters, selected corpus, upload status.
  - `QuestionComposer`: question, type selector, options editor, ask/run controls.
  - `AnswerPanel`: answer text, mode badge, confidence, latency, fallback warning.
  - `EvidenceViewer`: page thumbnail/preview, quote highlight, doc/page metadata.
  - `RetrievalTrace`: evidence count, source types, top scores, model fallback state.
  - `NotebookArtifacts`: summary, FAQ, timeline, glossary, comparison table.
  - `BenchmarkRunner`: upload question set, run progress, score summary, export JSON.
  - `FailureInspector`: wrong/failed question list, expected format, retrieved evidence, rerun.
- Variants and states: loading, empty corpus, parse failed, LLM failed with deterministic fallback, no evidence, benchmark running, benchmark completed, export ready.

## Accessibility
- Target standard: practical WCAG AA.
- Keyboard/focus behavior: all tabs, buttons, selects, upload, and evidence actions must be keyboard reachable with visible focus.
- Contrast/readability: maintain strong text contrast in light/dark mode; avoid text over gradients.
- Screen-reader semantics: nav landmarks, table headers, form labels, button names, status live regions for benchmark progress.
- Reduced motion: benchmark progress should not rely on animation alone.

## Responsive behavior
- Desktop: three-column workbench for Search & QA.
- Tablet: two-column layout, evidence panel moves below answer.
- Mobile: single-column tabs; document/evidence cards stack; benchmark table becomes grouped cards.
- Touch: buttons at least 36px high, upload and ask actions easy to hit.

## Interaction states
- Loading: skeleton rows for documents/evidence; benchmark progress bar with task counts.
- Empty: prompt to upload files or load sample set.
- Error: show exact failed layer, e.g. parser failed, backend offline, LLM fallback, no evidence.
- Success: answer card and evidence visible together; export button enabled after benchmark run.
- Disabled: ask/run buttons disabled only while that specific action is running.
- Offline/slow network: preserve current data and show retry.

## Content voice
- Tone: concise, factual, operational.
- Terminology: use “文档源 / Evidence / Page / Benchmark / LLM / 检索 trace” consistently.
- Microcopy rules: never claim answer is correct without evidence; show “模型失败，已回退规则答案” when applicable.

## Implementation constraints
- Framework/styling system: React + Vite + CSS variables + lucide-react.
- Design-token constraints: preserve light/dark variables; avoid introducing heavy UI framework unless needed.
- Performance constraints: benchmark UI must stay responsive during long runs; batch execution should show progress and allow exporting previous result.
- Compatibility constraints: local FastAPI backend, server-side API key, no frontend key storage.
- Test/screenshot expectations: verify desktop and mobile layouts with browser screenshots; check no overlapping text and no blank evidence areas.

## Open questions
- [ ] Should Notebook artifacts be part of the first implementation pass or a demo bonus?
- [ ] Should the primary visual identity stay purely enterprise SaaS or include subtle “NotebookLM research desk” cues?
- [ ] Should page preview render actual thumbnails now, or first show structured quote cards until thumbnail pipeline is ready?
