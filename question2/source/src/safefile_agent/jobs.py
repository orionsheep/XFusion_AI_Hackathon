from __future__ import annotations

import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .scanner import scan_directory


class ScanJobStore:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._jobs: dict[str, dict[str, Any]] = {}

    def start_scan(self, root: Path, max_files: int, enable_ocr: bool = False) -> str:
        job_id = uuid.uuid4().hex[:12]
        with self._lock:
            self._jobs[job_id] = {
                "job_id": job_id,
                "root": str(root),
                "status": "running",
                "started_at": datetime.now(timezone.utc).isoformat(),
                "finished_at": "",
                "scanned_files": 0,
                "analysis": None,
                "error": "",
            }
        thread = threading.Thread(target=self._run_scan, args=(job_id, root, max_files, enable_ocr), daemon=True)
        thread.start()
        return job_id

    def get(self, job_id: str) -> dict[str, Any]:
        with self._lock:
            if job_id not in self._jobs:
                raise KeyError(job_id)
            return dict(self._jobs[job_id])

    def _run_scan(self, job_id: str, root: Path, max_files: int, enable_ocr: bool) -> None:
        def progress(scanned_files: int) -> None:
            with self._lock:
                if job_id in self._jobs:
                    self._jobs[job_id]["scanned_files"] = scanned_files

        try:
            analysis = scan_directory(root, max_files=max_files, progress_callback=progress, enable_ocr=enable_ocr)
        except Exception as exc:  # pragma: no cover - guarded by API tests for success path
            with self._lock:
                self._jobs[job_id]["status"] = "failed"
                self._jobs[job_id]["error"] = str(exc)
                self._jobs[job_id]["finished_at"] = datetime.now(timezone.utc).isoformat()
            return
        with self._lock:
            self._jobs[job_id]["status"] = "complete"
            self._jobs[job_id]["analysis"] = analysis.to_dict()
            self._jobs[job_id]["scanned_files"] = analysis.summary.get("total_files", 0)
            self._jobs[job_id]["finished_at"] = datetime.now(timezone.utc).isoformat()
