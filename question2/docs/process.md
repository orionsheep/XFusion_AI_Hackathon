# SafeFile Agent Process Notes

## Understanding Method

The scanner walks the selected root directory and ignores common work folders such as `.git`, `.safefile_agent`, `node_modules`, and cache directories. For each file it records relative path, extension, MIME guess, size, timestamps, SHA-256 hash, category, text preview when safe, and signals such as stale or temporary naming.

## Planning Logic

The planner combines six signals:

1. File type: image, video, audio, document, code, archive, temporary, unknown.
2. Name and content keywords: invoice, receipt, course, lecture, meeting, roadmap, resume, screenshot, cache.
3. Optional OCR previews for image files when enabled and a local OCR command is available.
4. Context signals: stale files and duplicate hashes.
5. User profile routes: accepted route memories override default destinations when their targets pass SafeFile path validation.
6. Optional LLM semantic refinement: an OpenAI-compatible chat endpoint reviews already-safe proposals only.

Each move proposal includes a destination, category, confidence, risk level, reasons, and flags. Duplicate files are moved to review, not deleted.

The LLM adapter is deliberately downstream of deterministic safety planning. It requests JSON mode when available, treats file names and previews as untrusted data, validates target paths, clamps confidence values, and refuses to alter any proposal already marked for review. If the endpoint is unavailable or returns unusable JSON, the deterministic plan remains intact and the failure is recorded in plan insights.

## Confirmation And Safety

Analysis and planning are read-only. `apply` previews operations unless `--yes` is present. Confirmed execution only creates directories and moves files inside the selected root. Conflicting target names are preserved by adding suffixes such as `_1`. Every confirmed run writes `.safefile_agent/runs/<run-id>.json`, which powers undo.

SafeFile Agent refuses paths outside the selected root. It does not delete files, run shell commands, overwrite files, or access unrelated directories. Executables, scripts, macro-enabled Office files, and double-extension lures are routed to `Review/Risky` with explicit review flags.

Learned profile memory is also treated as untrusted data. `.safefile_agent/profile.json` stores structured route memories with confidence and acceptance counts, but planner use still validates target folders against the same allowed root set before applying a learned preference. Unsafe or stale memory falls back to deterministic semantic routing.

Confirmed runs also write `.safefile_agent/reports/<run-id>.json` and `.safefile_agent/reports/<run-id>.html`, so reviewers can inspect target folders, moved files, statuses, and explanations without replaying the operation.

## Web Interface

The Web UI is served by the same Python package and has no extra runtime dependency. It exposes chat-style prompts, directory input, quick actions, summary metrics, a review table, dry-run, confirmed apply, undo, and preference learning.

The Web server defaults to loopback. Non-loopback binds require an auth token, and state-changing POST requests must send it in `X-SafeFile-Token` or `Authorization: Bearer ...`. Browser-supplied LLM config paths are ignored; the server owns the config storage path.

OCR is opt-in from CLI/Web. When enabled, scanner attempts local image OCR and records successful extracted text as `content_preview` with an `ocr` signal. This keeps OCR as read-only metadata extraction; it does not change execution safety or file mutation rules.

Large directories can use background deep scan. The quick scan remains bounded for responsiveness, while `/api/deep-scan/start` launches a background scan and `/api/deep-scan/status` reports progress and returns the completed analysis.

## Benchmark Suite

`scripts/create_benchmark_suite.py` creates four reproducible scoring scenes:

1. `benchmark_small`: ordinary mixed files for baseline type and semantic classification.
2. `benchmark_risk`: suspicious executables, scripts, macro files, and duplicates for review behavior.
3. `benchmark_project`: Unity-like project folders with generated caches and logs to demonstrate skip policies.
4. `benchmark_image_scale`: configurable image-volume scenario for performance testing.

`scripts/score_benchmark_suite.py` runs the scanner and planner against those scenes and reports a percentage score with per-check details. The answer expectations live only in the external scorer; the runtime planner does not import the scorer or read expected labels. Planner improvements should therefore target general architecture signals: risk policy first, profile routes, semantic route tables, duplicate review, file-type fallback, and review gating.

## Unsupported Or Deliberately Deferred

- Full PDF/DOCX parsing is represented as a future plug-in point; the MVP only previews plain text-like formats.
- Image understanding now supports optional local OCR for common image files; deeper visual semantics remains a future plug-in point.
- The default planner uses deterministic AI-like semantic heuristics. An LLM adapter can be added as a drop-in recommender while keeping the same safety executor.
- Multi-user permission policy is documented through root confinement and skipped files, but deep OS permission modeling is not yet implemented.
