# Open Source Base Comparison For 赛题5

## Recommendation

Use a hybrid base instead of betting on one monolithic project:

1. **Primary application base:** `Cinnamon/kotaemon` if we want fastest hackathon customization, or `infiniflow/ragflow` if we want a heavier enterprise-style demo.
2. **Parsing layer:** `opendatalab/MinerU` first, `docling-project/docling` as fallback/alternative.
3. **Visual page fallback:** `OpenBMB/VisRAG` ideas or `HKUDS/RAG-Anything` ideas for chart/image/table-heavy pages.
4. **Competition-specific layer we must write ourselves:** benchmark JSON runner, page-level evidence mapper, and type-specific answer formatter.

For this competition, my practical choice is:

```text
kotaemon-style Web QA shell
  + MinerU/Docling parser abstraction
  + SQLite FTS5 / vector hybrid retrieval
  + option-aware QA engine
  + benchmark JSON batch runner
  + page thumbnail evidence preview
```

RAGFlow is stronger as an enterprise reference, but kotaemon is easier to bend quickly in a black-hackathon window.

## Compared Projects

| Project | Best Use | Strengths | Weaknesses For 赛题5 | Keep |
|---|---|---|---|---|
| `infiniflow/ragflow` | Enterprise RAG base | Deep document understanding, citations, multiple recall + reranking, heterogeneous sources, Dockerized Web app | Heavy stack, slower to deeply customize; benchmark batch format still custom | Ingestion/RAG architecture, citation UX, reranking pattern |
| `Cinnamon/kotaemon` | Hackable document QA UI | Clean Gradio UI, hybrid full-text + vector retriever, reranking, multimodal QA, document preview/citations, easy custom pipeline hooks | Gradio UI may look less polished than custom React; not benchmark-oriented | Primary base for rapid prototype |
| `langgenius/dify` | Workflow/LLMOps platform | Great workflow canvas, model management, logs, APIs, RAG support for PDFs/PPTs | Too platform-heavy; hard to make competition-specific retrieval/debug loop fast | Borrow workflow/debug concepts, not main base |
| `Mintplex-Labs/anything-llm` | Local private document chat | Very fast to demo, local-first, source citations, many model/vector integrations | Document parsing and retrieval control not specialized enough for PPT benchmark | Emergency fallback demo only |
| `labring/FastGPT` | Chinese knowledge-base QA platform | Chinese ecosystem, knowledge CRUD, hybrid retrieval + rerank, app evaluation, OpenAPI | License/stack complexity; customization under time pressure may be awkward | Borrow app evaluation and KB debug ideas |
| `docling-project/docling` | Document parsing component | PDF/PPTX/DOCX/XLSX, layout, reading order, tables, OCR, VLM support, JSON/Markdown export | Parser, not full app; legacy PPT still needs conversion | Parsing fallback and unified document schema inspiration |
| `opendatalab/MinerU` | High-accuracy multimodal parser | PDF/DOCX/PPTX/XLSX/images to Markdown/JSON, VLM+OCR, tables, formulas, reading order, chart/image extraction | Heavier dependency/model setup; may need tuning on Windows | Main parser candidate |
| `OpenBMB/VisRAG` | Visual retrieval over rendered pages | Avoids parse-loss by embedding page images with VLM; good for charts/diagrams | Not a full Web app; model/runtime cost; output format custom | Visual fallback for chart/table pages |
| `HKUDS/RAG-Anything` | Multimodal RAG framework | End-to-end multimodal pipeline, MinerU integration, multimodal KG, text/images/tables/equations | More research framework than competition app; may be too broad | Cross-modal routing and KG ideas |
| `Unstructured-IO/unstructured` | General document ETL | Mature partitioning, many formats, connectors | Complex install for full docs; PPT/table/chart extraction may need extras | Optional fallback loader |
| `deepset-ai/haystack` | Production RAG pipeline framework | Modular pipelines, explicit retrieval/routing/generation control | More framework than UI; slower to assemble a polished demo | Useful pattern if building from scratch |
| `run-llama/llama_index` | RAG framework | Rich loaders/indexes/agents, many integrations | Needs custom UI/batch runner; abstractions can hide retrieval details | Optional indexing utilities |

## Integrated Architecture

### 1. Parser Adapter Layer

Define one internal `PageRecord` schema and let every parser output into it:

```json
{
  "doc_id": "file name",
  "page": 1,
  "title": "slide title",
  "text": "reading-order text",
  "tables": [],
  "figures": [],
  "visual_caption": "",
  "thumbnail_path": "",
  "parser": "mineru|docling|pptx|pymupdf|visrag"
}
```

Use routing:

- PDF: MinerU first; PyMuPDF fast path if text extraction is clean.
- PPTX: python-pptx fast text extraction + MinerU/Docling for layout-heavy slides.
- PPT: LibreOffice headless conversion to PPTX/PDF, then parse.
- Image/table/chart-heavy page: render page thumbnail and run VLM caption.

### 2. Retrieval Layer

Combine the best ideas from kotaemon, RAGFlow, and FastGPT:

- full-text search for exact entities and numbers;
- vector search for semantic recall;
- fact index for percentages, dates, currencies, model names, units;
- RRF fusion;
- reranker with entity/number overlap;
- page preview and citation confidence.

This matters because the benchmark has many questions like “某指标是多少”“哪几项正确”“某表格中 B200 的方案和 TDP 是什么”。 Pure vector retrieval will miss these too often.

### 3. QA Layer

Do not use a generic chat prompt for all tasks. Add five handlers:

- `single_choice`: option entailment, return one letter.
- `multiple_choice`: classify each option, return sorted letter array.
- `true_false`: return only `✅` or `❌`.
- `short_answer`: extract exact span with unit.
- `open_ended`: synthesize from top evidence pages only.

This is the piece most open-source bases do not provide and where we can outperform a plain RAG demo.

### 4. UI Layer

Borrow kotaemon's clean document QA/citation pattern, but adjust to competition:

- document upload/delete/reindex;
- index status and failed-page logs;
- search and ask tabs;
- evidence thumbnails with page number;
- benchmark JSON runner;
- score/report panel;
- export final filled JSON.

### 5. Why This Beats A Single Base

RAGFlow/Dify/FastGPT are good products, but the competition score is not “does chat work?” It is “can the system fill 1116 structured tasks accurately, quickly, and reproducibly?” The integrated plan keeps a polished open-source UX while adding the missing benchmark-specific answering and export loop.

## Implementation Priority

1. Make MinerU/Docling/PyMuPDF output `PageRecord`.
2. Build FTS + vector + numeric fact retrieval.
3. Implement option-aware QA handlers.
4. Add batch JSON runner.
5. Add a minimal Web console with citations and export.
6. Add VisRAG-style rendered-page fallback for pages where text extraction is weak.

