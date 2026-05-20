from __future__ import annotations

import hashlib
import json
import re
import shutil
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any

from .memory_store import MemoryStore
from .models import MemoryHit, Question


def now_text() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def source_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def safe_library_dir(library_id: str) -> str:
    return re.sub(r"[^A-Za-z0-9_.-]+", "__", library_id).strip("_") or "library"


def read_json(path: Path, fallback: Any) -> Any:
    if not path.exists():
        return fallback
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return fallback


@dataclass(slots=True)
class MemoryLibrary:
    library_id: str
    scope_type: str
    store: MemoryStore
    qa_pair_id: str = ""
    task: str = ""
    context_index: int = 0
    title: str = ""
    source_paths: list[str] = field(default_factory=list)
    source_hashes: dict[str, str] = field(default_factory=dict)
    chunk_count: int = 0
    created_at: str = ""
    updated_at: str = ""
    path: Path | None = None

    def manifest(self) -> dict[str, Any]:
        return {
            "library_id": self.library_id,
            "scope_type": self.scope_type,
            "qa_pair_id": self.qa_pair_id,
            "task": self.task,
            "context_index": self.context_index,
            "title": self.title,
            "source_paths": self.source_paths,
            "source_hashes": self.source_hashes,
            "chunk_count": self.chunk_count or self.store.chunk_count,
            "index_stats": self.store.index_stats(),
            "created_at": self.created_at,
            "updated_at": self.updated_at,
            "path": str(self.path) if self.path else "",
        }


class MemoryLibraryRegistry:
    """File-backed registry of physically isolated memory libraries."""

    def __init__(self, dataset_dir: str | Path, root_dir: str | Path) -> None:
        self.dataset_dir = Path(dataset_dir)
        self.root_dir = Path(root_dir)
        self.libraries_dir = self.root_dir / "libraries"
        self.benchmark_manifest_path = self.root_dir / "benchmark_manifest.json"
        self.root_dir.mkdir(parents=True, exist_ok=True)
        self.libraries_dir.mkdir(parents=True, exist_ok=True)

    def library_path(self, library_id: str) -> Path:
        return self.libraries_dir / safe_library_dir(library_id)

    def list_manifests(self, scope_type: str | None = None) -> list[dict[str, Any]]:
        manifests: list[dict[str, Any]] = []
        for manifest_path in sorted(self.libraries_dir.glob("*/manifest.json")):
            manifest = read_json(manifest_path, {})
            if not isinstance(manifest, dict):
                continue
            if scope_type and manifest.get("scope_type") != scope_type:
                continue
            manifests.append(manifest)
        manifests.sort(key=lambda item: (str(item.get("scope_type", "")), str(item.get("library_id", ""))))
        return manifests

    def get_manifest(self, library_id: str) -> dict[str, Any]:
        return read_json(self.library_path(library_id) / "manifest.json", {})

    def get_library(self, library_id: str) -> MemoryLibrary:
        path = self.library_path(library_id)
        manifest = read_json(path / "manifest.json", {})
        if not manifest:
            raise FileNotFoundError(f"Memory library not found: {library_id}")
        store = MemoryStore()
        chunks = read_json(path / "chunks.json", [])
        if isinstance(chunks, list):
            store.load_chunks(chunks)
        return MemoryLibrary(
            library_id=str(manifest.get("library_id", library_id)),
            scope_type=str(manifest.get("scope_type", "")),
            store=store,
            qa_pair_id=str(manifest.get("qa_pair_id", "")),
            task=str(manifest.get("task", "")),
            context_index=int(manifest.get("context_index", 0) or 0),
            title=str(manifest.get("title", "")),
            source_paths=list(manifest.get("source_paths", []) or []),
            source_hashes=dict(manifest.get("source_hashes", {}) or {}),
            chunk_count=int(manifest.get("chunk_count", store.chunk_count) or store.chunk_count),
            created_at=str(manifest.get("created_at", "")),
            updated_at=str(manifest.get("updated_at", "")),
            path=path,
        )

    def persist_library(self, library: MemoryLibrary) -> None:
        path = self.library_path(library.library_id)
        path.mkdir(parents=True, exist_ok=True)
        (path / "sources").mkdir(parents=True, exist_ok=True)
        library.path = path
        library.chunk_count = library.store.chunk_count
        manifest = library.manifest()
        manifest["path"] = str(path)
        (path / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
        (path / "chunks.json").write_text(json.dumps(library.store.to_chunk_dicts(), ensure_ascii=False, indent=2), encoding="utf-8")

    def append_event(self, library_id: str, event: str, payload: dict[str, Any] | None = None) -> None:
        path = self.library_path(library_id)
        path.mkdir(parents=True, exist_ok=True)
        record = {
            "time": now_text(),
            "event": event,
            "library_id": library_id,
            "payload": payload or {},
        }
        with (path / "events.jsonl").open("a", encoding="utf-8") as handle:
            handle.write(json.dumps(record, ensure_ascii=False) + "\n")

    def events(self, library_id: str, limit: int = 80) -> list[dict[str, Any]]:
        path = self.library_path(library_id) / "events.jsonl"
        if not path.exists():
            return []
        lines = path.read_text(encoding="utf-8").splitlines()[-limit:]
        events: list[dict[str, Any]] = []
        for line in lines:
            try:
                events.append(json.loads(line))
            except json.JSONDecodeError:
                continue
        return events

    def append_trace(self, library_id: str, trace: dict[str, Any]) -> None:
        path = self.library_path(library_id)
        path.mkdir(parents=True, exist_ok=True)
        existing = read_json(path / "debug_traces.json", {"traces": []})
        traces = existing.get("traces", []) if isinstance(existing, dict) else []
        if not isinstance(traces, list):
            traces = []
        traces.append(trace)
        (path / "debug_traces.json").write_text(json.dumps({"traces": traces[-200:]}, ensure_ascii=False, indent=2), encoding="utf-8")

    def traces(self, library_id: str, limit: int = 40) -> list[dict[str, Any]]:
        data = read_json(self.library_path(library_id) / "debug_traces.json", {"traces": []})
        traces = data.get("traces", []) if isinstance(data, dict) else []
        return traces[-limit:] if isinstance(traces, list) else []

    def build_benchmark_libraries(self) -> dict[str, Any]:
        questions = self._load_benchmark_questions()
        expected_ids = {f"bench::{question.qa_pair_id}" for question in questions}
        for manifest in self.list_manifests(scope_type="benchmark_question"):
            library_id = str(manifest.get("library_id", ""))
            if library_id and library_id not in expected_ids:
                self.reset_library(library_id)
        manifests: list[dict[str, Any]] = []
        for question in questions:
            library = self.build_benchmark_library(question)
            manifests.append(library.manifest())
        payload = {
            "updated_at": now_text(),
            "dataset": str(self.dataset_dir),
            "library_count": len(manifests),
            "libraries": manifests,
        }
        self.benchmark_manifest_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        return payload

    def ensure_benchmark_libraries(self) -> dict[str, Any]:
        questions = self._load_benchmark_questions()
        existing = {m.get("library_id") for m in self.list_manifests(scope_type="benchmark_question")}
        expected = {f"bench::{question.qa_pair_id}" for question in questions}
        if expected and existing == expected:
            return {
                "updated_at": now_text(),
                "dataset": str(self.dataset_dir),
                "library_count": len(expected),
                "libraries": [self.get_manifest(library_id) for library_id in sorted(expected)],
                "reused": True,
            }
        return self.build_benchmark_libraries()

    def build_benchmark_library(self, question: Question) -> MemoryLibrary:
        library_id = f"bench::{question.qa_pair_id}"
        context_file = self.dataset_dir / "reference" / question.task / "contexts" / f"{question.context_index:03d}.txt"
        text = context_file.read_text(encoding="utf-8")
        source_path = str(context_file.relative_to(self.dataset_dir))
        store = MemoryStore()
        store.add_context(question.task, question.context_index, text, source_path=source_path)
        created = now_text()
        library = MemoryLibrary(
            library_id=library_id,
            scope_type="benchmark_question",
            store=store,
            qa_pair_id=question.qa_pair_id,
            task=question.task,
            context_index=question.context_index,
            title=f"{question.qa_pair_id} isolated memory",
            source_paths=[source_path],
            source_hashes={source_path: source_hash(text)},
            created_at=created,
            updated_at=created,
        )
        path = self.library_path(library_id)
        if path.exists():
            shutil.rmtree(path)
        self.persist_library(library)
        (path / "sources" / context_file.name).write_text(text, encoding="utf-8")
        self.append_event(library_id, "benchmark_library_built", {
            "qa_pair_id": question.qa_pair_id,
            "task": question.task,
            "context_index": question.context_index,
            "source_path": source_path,
            "chunk_count": store.chunk_count,
        })
        return library

    def library_for_question(self, question: Question) -> MemoryLibrary:
        library_id = f"bench::{question.qa_pair_id}"
        if not (self.library_path(library_id) / "manifest.json").exists():
            self.build_benchmark_library(question)
        return self.get_library(library_id)

    def create_dynamic_library(self, title: str, documents: list[dict[str, Any]]) -> MemoryLibrary:
        clean_docs = []
        for index, doc in enumerate(documents, start=1):
            name = str(doc.get("name") or f"pasted-note-{index}").strip()
            content = str(doc.get("content") or "")
            if not content.strip():
                continue
            source_type = str(doc.get("source_type") or "paste")
            clean_docs.append({"name": name, "content": content, "source_type": source_type})
        if not clean_docs:
            raise ValueError("No non-empty dynamic documents supplied.")

        slug = re.sub(r"[^A-Za-z0-9\u4e00-\u9fff]+", "-", title or "dynamic-demo").strip("-")[:40] or "dynamic-demo"
        timestamp = datetime.now().strftime("%Y%m%d%H%M%S%f")
        library_id = f"dyn::{timestamp}::{slug}"
        store = MemoryStore()
        source_paths: list[str] = []
        hashes: dict[str, str] = {}
        created = now_text()
        library = MemoryLibrary(
            library_id=library_id,
            scope_type="dynamic_demo",
            store=store,
            task="dynamic_demo",
            context_index=0,
            title=title or "动态演示数据批次",
            created_at=created,
            updated_at=created,
        )
        path = self.library_path(library_id)
        path.mkdir(parents=True, exist_ok=True)
        sources_dir = path / "sources"
        sources_dir.mkdir(parents=True, exist_ok=True)
        for index, doc in enumerate(clean_docs, start=1):
            suffix = Path(doc["name"]).suffix or ".txt"
            filename = f"{index:03d}-{safe_library_dir(Path(doc['name']).stem)[:80]}{suffix}"
            source_path = f"sources/{filename}"
            (sources_dir / filename).write_text(doc["content"], encoding="utf-8")
            source_paths.append(source_path)
            hashes[source_path] = source_hash(doc["content"])
            store.add_context(
                "dynamic_demo",
                0,
                doc["content"],
                source_path=source_path,
            )
        library.source_paths = source_paths
        library.source_hashes = hashes
        self.persist_library(library)
        self.append_event(library_id, "dynamic_ingest_received", {"documents": len(clean_docs), "title": library.title})
        self.append_event(library_id, "sources_written", {"source_paths": source_paths})
        self.append_event(library_id, "source_hashes_created", {"source_hashes": hashes})
        self.append_event(library_id, "chunks_indexed", {"chunk_count": store.chunk_count, "index_stats": store.index_stats()})
        return library

    def audit_library(self, library_id: str) -> dict[str, Any]:
        library = self.get_library(library_id)
        allowed = set(library.source_paths)
        traces = self.traces(library_id)
        used: set[str] = set()
        for trace in traces:
            for evidence in trace.get("evidence", []) or []:
                metadata = evidence.get("metadata") or {}
                source = evidence.get("source_path") or metadata.get("source_path", "")
                if source:
                    used.add(str(source))
        source_hash_ok = True
        hash_details: list[dict[str, Any]] = []
        if library.path:
            for source_path, expected_hash in library.source_hashes.items():
                source_file = library.path / source_path
                actual = source_hash(source_file.read_text(encoding="utf-8")) if source_file.exists() else ""
                ok = actual == expected_hash
                source_hash_ok = source_hash_ok and ok
                hash_details.append({"source_path": source_path, "expected": expected_hash, "actual": actual, "ok": ok})
        isolation_pass = used.issubset(allowed)
        return {
            "library_id": library_id,
            "scope_type": library.scope_type,
            "allowed_sources": sorted(allowed),
            "used_sources": sorted(used),
            "isolation": {
                "passed": isolation_pass,
                "unexpected_sources": sorted(used - allowed),
            },
            "source_hashes": {
                "passed": source_hash_ok,
                "items": hash_details,
            },
            "events": self.events(library_id),
            "recent_traces": traces,
        }

    def reset_library(self, library_id: str) -> None:
        path = self.library_path(library_id)
        if path.exists():
            shutil.rmtree(path)

    def _load_benchmark_questions(self) -> list[Question]:
        all_questions = read_json(self.dataset_dir / "reference" / "all_questions.json", {})
        questions: list[Question] = []
        if isinstance(all_questions, dict):
            for task, payload in all_questions.items():
                if not isinstance(payload, dict):
                    continue
                for item in payload.get("qa_pairs", []) or []:
                    questions.append(Question.from_payload(task, payload, item))
        if questions:
            return questions
        reference_dir = self.dataset_dir / "reference"
        for task_dir in sorted(reference_dir.iterdir()):
            if not task_dir.is_dir():
                continue
            payload = read_json(task_dir / "questions.json", {})
            if not isinstance(payload, dict):
                continue
            for item in payload.get("qa_pairs", []) or []:
                questions.append(Question.from_payload(task_dir.name, payload, item))
        return questions


def evidence_sources(hits: list[MemoryHit]) -> list[str]:
    sources = []
    for hit in hits:
        source = str(hit.metadata.get("source_path", ""))
        if source and source not in sources:
            sources.append(source)
    return sources
