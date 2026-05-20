# SafeFile Agent

SafeFile Agent is a hackathon-ready file organizing assistant: it scans a messy directory, explains what it found, proposes a safe organization plan, applies moves only after confirmation, writes an undo log, and learns simple user routing preferences.

## Why This Fits The Problem

- **Explainable:** every proposed move has a target folder, confidence, risk level, flags, and reasons.
- **Reversible:** confirmed runs write logs under `.safefile_agent/runs`, and `undo` restores moved files.
- **Learnable:** accepted plans update `.safefile_agent/profile.json` with structured route memories, confidence, and compatibility keyword routes.
- **Safe by default:** planning is read-only, `apply` is dry-run unless `--yes` is passed, no delete operations are generated.
- **Risk-aware:** executable/script files, macro-enabled Office files, and double-extension lures are routed to `Review/Risky`.
- **Auditable:** confirmed runs write undo logs plus JSON/HTML execution reports under `.safefile_agent/reports`.
- **Real filesystem demo:** the tool runs against ordinary Windows, Linux, or macOS folders.

## Quick Start

```powershell
python -m pip install -e .
python scripts/create_demo_dataset.py demo_messy
python scripts/create_benchmark_suite.py benchmarks --image-count 500
python scripts/score_benchmark_suite.py benchmarks
New-Item -ItemType Directory -Force demo_outputs
python -m safefile_agent analyze demo_messy --output demo_outputs/analysis.json
python -m safefile_agent analyze demo_messy --ocr --output demo_outputs/analysis-ocr.json
python -m safefile_agent plan demo_messy --output demo_outputs/plan.json
python -m safefile_agent llm-test
python -m safefile_agent plan demo_messy --ocr --llm --output demo_outputs/plan-llm.json
python -m safefile_agent apply demo_messy --plan demo_outputs/plan.json
python -m safefile_agent apply demo_messy --plan demo_outputs/plan.json --yes
```

Undo the latest confirmed run:

```powershell
$run = Get-ChildItem demo_messy/.safefile_agent/runs/*.json | Sort-Object LastWriteTime | Select-Object -Last 1
python -m safefile_agent undo demo_messy --run-id $run.BaseName
```

Learn from accepted routes:

```powershell
python -m safefile_agent learn demo_messy --plan demo_outputs/plan.json
```

## Web Chat UI

Start the browser interface:

```powershell
python -m safefile_agent web --host 127.0.0.1 --port 8765
```

Then open:

```text
http://127.0.0.1:8765
```

The Web UI provides:

- chat-style prompts such as `请扫描这个目录并生成整理方案`
- directory input and quick action buttons
- scan summary cards
- compact risk groups: `review` first, then `safe`, with target folders collapsed under each risk group
- dry-run, confirmed apply, undo, and learn-preference actions
- background deep scan with progress polling for large directories
- execution history with target folders, sample files, and report paths
- project-owned SafeFile logo, top navigation, separate history, settings, and help pages
- optional image OCR for screenshots, receipts, and scanned notes when Tesseract is available

The Web server is local-first. Binding to a non-loopback host such as `0.0.0.0` requires `--auth-token` or `SAFEFILE_WEB_AUTH_TOKEN`; state-changing POST routes then require `X-SafeFile-Token` or `Authorization: Bearer ...`.

LLM adapter status: configurable. The project includes an OpenAI-compatible adapter for the competition endpoint `http://218.28.9.108:50053/v1`, defaulting to `xfusion/DeepSeek-V4-Flash`. Set `SAFEFILE_LLM_API_KEY` or save the key in the Web UI settings panel. The LLM refines semantic routing only; the safety executor still requires preview/confirmation and never deletes files.

The adapter requests JSON mode when the provider supports it, falls back for compatible providers that do not, validates every suggested target path, ignores all review-gated files, and treats file names/previews as untrusted data. Use `python -m safefile_agent llm-test` or the Web UI settings page to verify connectivity without exposing the API key.

## Commands

- `analyze ROOT --output analysis.json`: scans metadata, file types, text previews, stale signals, and hashes.
- `analyze ROOT --ocr --output analysis.json`: also extracts text from image files when OCR is available.
- `plan ROOT --output plan.json`: creates explainable move proposals with risk and safety notes.
- `plan ROOT --ocr --llm --output plan.json`: uses OCR previews plus configured LLM semantic refinement after deterministic safety planning.
- `llm-test`: checks the configured LLM endpoint and reports a masked status plus latency.
- `apply ROOT --plan plan.json`: dry-run preview of the plan.
- `apply ROOT --plan plan.json --yes`: creates folders and moves files with conflict-safe names.
- `undo ROOT --run-id RUN_ID`: reverses a confirmed run.
- `learn ROOT --plan plan.json`: saves accepted route memories to the local profile.
- `web --host 127.0.0.1 --port 8765`: starts the browser-based chat UI.

## Demo Benchmark Scenes

`scripts/create_demo_dataset.py` creates a compact demo. `scripts/create_benchmark_suite.py` creates broader scenes that map to the scoring rubric:

- mixed downloads and desktop dumps
- finance, career, study, work, screenshot, code, archive, temporary files
- stale archive candidate
- duplicated files that are marked for review but never deleted
- nested folders and conflict-safe execution paths
- risky executables/scripts/macro files routed to review
- project folders with generated caches that should be skipped
- image-scale folders for performance testing

Score a generated suite with:

```powershell
python scripts/score_benchmark_suite.py demo_benchmarks
```

The scorer is external to the runtime planner. It checks public rubric behavior while the planner uses only file metadata, content previews, risk signals, duplicate hashes, profile routes, and semantic routing rules.

## Current Boundaries

This prototype uses deterministic semantic heuristics and a profile file as the default safety baseline. Accepted plans are learned as structured route memories with confidence and acceptance counts; legacy `keyword_routes` are still preserved for compatibility. Profile targets are treated as untrusted input and ignored if they point outside the allowed SafeFile roots. When configured, the LLM adapter can refine non-risky semantic routes, but it cannot override `Review/Risky` security policy, delete files, execute commands, or move files outside the selected root.

OCR is optional and local. Set `SAFEFILE_OCR=1` or pass `--ocr`; SafeFile Agent will use the `tesseract` command on supported image files if it is installed, or `SAFEFILE_OCR_COMMAND` if you need to point at a custom executable. OCR text is stored only as scan preview text and feeds the same explainable planner.
