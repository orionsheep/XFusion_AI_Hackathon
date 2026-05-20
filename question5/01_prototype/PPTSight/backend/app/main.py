from __future__ import annotations

import json
import threading
import time
import uuid
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from .config import Settings
from .db import connect, init_db
from .ingest import parse_document
from .services import WorkspaceService


class SearchRequest(BaseModel):
    query: str
    limit: int = 5


class BenchmarkRequest(BaseModel):
    payload: dict[str, Any]


def create_app(settings: Settings | None = None) -> FastAPI:
    app_settings = settings or Settings()
    init_db(app_settings.database_path)
    conn = connect(app_settings.database_path)
    service = WorkspaceService(conn, app_settings.storage_dir, settings=app_settings)
    service.llm_client.timeout_seconds = app_settings.llm_timeout_seconds
    service.llm_client.max_retries = app_settings.llm_max_retries
    service.llm_client.retry_base_seconds = app_settings.llm_retry_base_seconds

    api = FastAPI(title="PPT Structured QA", version="0.1.0")
    api.state.settings = app_settings
    api.state.workspace = service
    api.state.benchmark_jobs = {}
    api.state.benchmark_jobs_lock = threading.Lock()

    api.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @api.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @api.get("/config")
    def config_summary() -> dict[str, str | int]:
        return {
            "storageDir": app_settings.storage_dir,
            "embeddingModel": app_settings.embedding_model,
            "llmModel": app_settings.llm_model,
            "retrievalTopK": app_settings.retrieval_top_k,
            "batchConcurrency": app_settings.batch_concurrency,
            "llmMaxInFlight": app_settings.llm_max_in_flight,
        }

    @api.get("/api/models")
    def model_catalog() -> dict[str, Any]:
        return {
            "baseUrl": app_settings.llm_base_url,
            "defaultModel": app_settings.llm_model,
            "apiKeyConfigured": bool(app_settings.llm_api_key),
            "models": app_settings.available_llm_models,
            "maxInFlight": app_settings.llm_max_in_flight,
            "topK": app_settings.llm_top_k,
        }

    @api.get("/api/dashboard")
    def dashboard() -> dict[str, int]:
        return service.dashboard()

    @api.get("/api/documents")
    def documents() -> list[dict[str, Any]]:
        return service.documents()

    @api.get("/api/insights")
    def insights() -> dict[str, Any]:
        return service.insight_pack()

    @api.post("/api/documents/load-sample")
    def load_sample(limit: int = 3) -> dict[str, int]:
        loaded = 0
        pages_indexed = 0
        errors = 0
        for path in _sample_documents()[: max(1, limit)]:
            try:
                pages = parse_document(path, Path(app_settings.storage_dir) / "converted")
            except Exception:
                errors += 1
                continue
            if not pages:
                continue
            service.add_document_pages(path.name, path, path.suffix.lower().lstrip("."), pages)
            loaded += 1
            pages_indexed += len(pages)
        return {"documentsLoaded": loaded, "pagesIndexed": pages_indexed, "errors": errors}

    @api.post("/api/documents/upload")
    async def upload_document(file: UploadFile = File(...)) -> dict[str, Any]:
        if not file.filename:
            raise HTTPException(status_code=400, detail="Missing filename")
        suffix = Path(file.filename).suffix.lower()
        if suffix not in {".pdf", ".pptx", ".ppt"}:
            raise HTTPException(status_code=400, detail="Only PDF, PPTX and PPT files are supported")
        upload_dir = Path(app_settings.storage_dir) / "uploads"
        upload_dir.mkdir(parents=True, exist_ok=True)
        target = upload_dir / Path(file.filename).name
        target.write_bytes(await file.read())
        pages = parse_document(target, Path(app_settings.storage_dir) / "converted")
        document_id = service.add_document_pages(target.name, target, suffix.lstrip("."), pages)
        return {"id": document_id, "filename": target.name, "pagesIndexed": len(pages), "status": "indexed"}

    @api.delete("/api/documents/{document_id}")
    def delete_document(document_id: int) -> dict[str, bool]:
        return {"deleted": service.delete_document(document_id)}

    @api.post("/api/search")
    def search(request: SearchRequest) -> dict[str, Any]:
        return {"results": service.search(request.query, request.limit)}

    @api.post("/api/qa")
    def qa(task: dict[str, Any]) -> dict[str, Any]:
        return service.answer_question(task)

    @api.post("/api/benchmark/fill")
    def fill_benchmark(payload: dict[str, Any]) -> dict[str, Any]:
        return service.fill_tasks(payload)

    @api.post("/api/benchmark/jobs")
    def start_benchmark_job(payload: dict[str, Any]) -> dict[str, str]:
        tasks = payload.get("tasks")
        if not isinstance(tasks, list):
            raise HTTPException(status_code=400, detail="Payload must contain a tasks array")

        job_id = uuid.uuid4().hex
        job = {
            "jobId": job_id,
            "status": "queued",
            "done": 0,
            "total": len(tasks),
            "percent": 0,
            "result": None,
            "error": None,
            "startedAt": time.time(),
            "finishedAt": None,
        }
        with api.state.benchmark_jobs_lock:
            api.state.benchmark_jobs[job_id] = job

        thread = threading.Thread(target=_run_benchmark_job, args=(api, job_id, payload), daemon=True)
        thread.start()
        return {"jobId": job_id}

    @api.get("/api/benchmark/jobs/{job_id}")
    def benchmark_job(job_id: str) -> dict[str, Any]:
        with api.state.benchmark_jobs_lock:
            job = api.state.benchmark_jobs.get(job_id)
            if not job:
                raise HTTPException(status_code=404, detail="Benchmark job not found")
            return dict(job)

    @api.post("/api/benchmark/run-sample")
    def run_sample_benchmark(limit: int = 20, use_llm: bool = False) -> dict[str, Any]:
        question_set = _sample_question_set()
        question_set["tasks"] = question_set.get("tasks", [])[: max(1, limit)]
        if use_llm:
            _attach_llm_config(question_set, app_settings)
        filled = service.fill_tasks(question_set)
        output_dir = Path(app_settings.storage_dir) / "outputs"
        output_dir.mkdir(parents=True, exist_ok=True)
        output_path = output_dir / "sample_submission.json"
        output_path.write_text(json.dumps(filled, ensure_ascii=False, indent=2), encoding="utf-8")
        return {
            "tasksTotal": len(filled.get("tasks", [])),
            "success": sum(1 for task in filled.get("tasks", []) if task.get("status") == "success"),
            "outputPath": str(output_path),
            "submission": filled,
        }

    return api


def _run_benchmark_job(api: FastAPI, job_id: str, payload: dict[str, Any]) -> None:
    service: WorkspaceService = api.state.workspace

    def update_job(**changes: Any) -> None:
        with api.state.benchmark_jobs_lock:
            job = api.state.benchmark_jobs[job_id]
            job.update(changes)

    def update_progress(done: int, total: int, _task: dict[str, Any]) -> None:
        percent = 100 if total == 0 else round(done * 100 / total, 1)
        update_job(status="running", done=done, total=total, percent=percent)

    try:
        total = len(payload.get("tasks", []))
        update_job(status="running", total=total, percent=100 if total == 0 else 0)
        result = service.fill_tasks_with_progress(payload, on_progress=update_progress)
        update_job(
            status="completed",
            done=total,
            total=total,
            percent=100,
            result=result,
            finishedAt=time.time(),
        )
    except Exception as exc:  # noqa: BLE001 - keep benchmark job errors visible to the UI.
        update_job(status="failed", error=str(exc), finishedAt=time.time())


def _repo_root() -> Path:
    return Path(__file__).resolve().parents[2]


def _sample_documents() -> list[Path]:
    docs_dir = next(_repo_root().glob("*/dataset/documents"))
    return sorted(
        [path for path in docs_dir.iterdir() if path.suffix.lower() in {".pdf", ".pptx", ".ppt"}],
        key=lambda path: (path.suffix.lower() == ".ppt", path.name),
    )


def _sample_question_set() -> dict[str, Any]:
    question_path = next(_repo_root().glob("*/json/question_set.json"))
    return json.loads(question_path.read_text(encoding="utf-8"))


def _attach_llm_config(question_set: dict[str, Any], settings: Settings) -> None:
    for task in question_set.get("tasks", []):
        task["llm"] = {
            "enabled": True,
            "baseUrl": settings.llm_base_url,
            "model": settings.llm_model,
            "stream": False,
            "topK": settings.llm_top_k,
            "maxEvidenceChars": settings.llm_max_evidence_chars,
        }


app = create_app()
