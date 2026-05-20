from __future__ import annotations

import math
import re
from collections import Counter, defaultdict
from pathlib import Path
from typing import Iterable

from .models import MemoryHit

TOKEN_RE = re.compile(r"[A-Za-z][A-Za-z0-9_-]*|[\u4e00-\u9fff]{1,4}|\d{1,2}:\d{2}|\d+")
SECTION_RE = re.compile(
    r"(?m)^(?:"
    r"Message digest|Desk ledger|Operations brief|"
    r"Archive notice|Revision sheet|Meeting minutes|"
    r"Long-form guide|Handbook chapter|Review report|Section brief|Module note|"
    r"Labeled case|Routing example|Training memo|"
    r"服务台流水|活动备忘|邮件摘录|会议纪要|归档通知|修订单|"
    r"手册章节|复盘报告|执行长记"
    r")\s*[|｜]\s*([^\n\r]+)"
)


def tokenize(text: str) -> list[str]:
    return [tok.lower() for tok in TOKEN_RE.findall(text)]


def split_document(text: str) -> list[tuple[str, str]]:
    """Split a benchmark context into memory chunks.

    The synthetic benchmark uses record-like headings.  We keep each record as a
    chunk and attach the heading as `chunk_id`.  If no heading can be found, the
    function falls back to paragraph chunks.
    """
    matches = list(SECTION_RE.finditer(text))
    if not matches:
        parts = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
        return [(f"paragraph-{i:03d}", p) for i, p in enumerate(parts)]

    chunks: list[tuple[str, str]] = []
    for i, m in enumerate(matches):
        start = m.start()
        end = matches[i + 1].start() if i + 1 < len(matches) else len(text)
        chunk_id = m.group(1).strip()
        chunk_text = text[start:end].strip()
        if chunk_text:
            chunks.append((chunk_id, chunk_text))
    return chunks


class MemoryStore:
    """A small layered memory store with deterministic lexical retrieval.

    The store has a document layer (context files), a chunk layer (records), and
    a token layer (inverted index).  It deliberately avoids external embedding
    services so that the prototype remains reproducible.
    """

    def __init__(self) -> None:
        self._chunks: list[MemoryHit] = []
        self._tf: list[Counter[str]] = []
        self._df: Counter[str] = Counter()
        self._inverted: dict[str, list[int]] = defaultdict(list)

    @property
    def chunk_count(self) -> int:
        return len(self._chunks)

    def index_stats(self) -> dict[str, int]:
        return {
            "chunks": len(self._chunks),
            "documents": len({str(hit.metadata.get("source_path", "")) for hit in self._chunks if hit.metadata.get("source_path")}),
            "unique_tokens": len(self._df),
            "posting_lists": len(self._inverted),
        }

    def iter_chunks(self, task: str | None = None, context_index: int | None = None) -> list[MemoryHit]:
        result: list[MemoryHit] = []
        for hit in self._chunks:
            if task is not None and hit.task != task:
                continue
            if context_index is not None and hit.context_index != context_index:
                continue
            result.append(MemoryHit(
                task=hit.task,
                context_index=hit.context_index,
                chunk_id=hit.chunk_id,
                score=hit.score,
                text=hit.text,
                metadata=dict(hit.metadata),
            ))
        return result

    def add_chunk(
        self,
        task: str,
        context_index: int,
        chunk_id: str,
        text: str,
        source_path: str = "",
        metadata: dict | None = None,
    ) -> None:
        idx = len(self._chunks)
        tokens = tokenize(text)
        tf = Counter(tokens)
        for token in tf:
            self._df[token] += 1
            self._inverted[token].append(idx)
        merged_metadata = dict(metadata or {})
        if source_path:
            merged_metadata["source_path"] = source_path
        self._tf.append(tf)
        self._chunks.append(MemoryHit(
            task=task,
            context_index=context_index,
            chunk_id=chunk_id,
            score=0.0,
            text=text,
            metadata=merged_metadata,
        ))

    def add_context(self, task: str, context_index: int, text: str, source_path: str = "") -> None:
        for chunk_id, chunk_text in split_document(text):
            self.add_chunk(task, context_index, chunk_id, chunk_text, source_path)

    def to_chunk_dicts(self) -> list[dict]:
        return [
            {
                "task": hit.task,
                "context_index": hit.context_index,
                "chunk_id": hit.chunk_id,
                "text": hit.text,
                "metadata": dict(hit.metadata),
            }
            for hit in self._chunks
        ]

    def load_chunks(self, chunks: Iterable[dict]) -> None:
        for chunk in chunks:
            self.add_chunk(
                task=str(chunk.get("task", "")),
                context_index=int(chunk.get("context_index", 0) or 0),
                chunk_id=str(chunk.get("chunk_id", "")),
                text=str(chunk.get("text", "")),
                source_path=str((chunk.get("metadata") or {}).get("source_path", "")),
                metadata=dict(chunk.get("metadata") or {}),
            )

    def load_dataset(self, dataset_dir: str | Path) -> None:
        dataset_dir = Path(dataset_dir)
        reference_dir = dataset_dir / "reference"
        for task_dir in sorted(reference_dir.iterdir()):
            if not task_dir.is_dir():
                continue
            contexts_dir = task_dir / "contexts"
            if not contexts_dir.exists():
                continue
            for context_file in sorted(contexts_dir.glob("*.txt")):
                try:
                    context_index = int(context_file.stem)
                except ValueError:
                    context_index = 0
                self.add_context(
                    task=task_dir.name,
                    context_index=context_index,
                    text=context_file.read_text(encoding="utf-8"),
                    source_path=str(context_file.relative_to(dataset_dir)),
                )

    def search(self, query: str, task: str | None = None, context_index: int | None = None, top_k: int = 5) -> list[MemoryHit]:
        query_tokens = tokenize(query)
        if not query_tokens:
            return []
        q_tf = Counter(query_tokens)
        candidate_ids: set[int] = set()
        for token in q_tf:
            candidate_ids.update(self._inverted.get(token, []))
        if not candidate_ids:
            candidate_ids = set(range(len(self._chunks)))

        n = max(len(self._chunks), 1)
        scores: list[tuple[float, int]] = []
        for idx in candidate_ids:
            hit = self._chunks[idx]
            if task is not None and hit.task != task:
                continue
            if context_index is not None and hit.context_index != context_index:
                continue
            tf = self._tf[idx]
            # Lightweight TF-IDF cosine plus exact phrase bonus for structured records.
            dot = 0.0
            q_norm = 0.0
            d_norm = 0.0
            for token, q_count in q_tf.items():
                idf = math.log((n + 1) / (self._df.get(token, 0) + 1)) + 1.0
                q_w = q_count * idf
                d_w = tf.get(token, 0) * idf
                dot += q_w * d_w
                q_norm += q_w * q_w
            for token, d_count in tf.items():
                idf = math.log((n + 1) / (self._df.get(token, 0) + 1)) + 1.0
                d_norm += (d_count * idf) ** 2
            cosine = dot / (math.sqrt(q_norm) * math.sqrt(d_norm) + 1e-9)
            phrase_bonus = sum(1 for token in set(q_tf) if token in hit.text.lower()) / max(len(set(q_tf)), 1)
            score = cosine + 0.15 * phrase_bonus
            if score > 0:
                scores.append((score, idx))

        scores.sort(reverse=True)
        result: list[MemoryHit] = []
        for score, idx in scores[:top_k]:
            base = self._chunks[idx]
            result.append(MemoryHit(
                task=base.task,
                context_index=base.context_index,
                chunk_id=base.chunk_id,
                score=score,
                text=base.text,
                metadata=dict(base.metadata),
            ))
        return result
