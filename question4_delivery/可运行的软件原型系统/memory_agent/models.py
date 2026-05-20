from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


@dataclass(slots=True)
class Question:
    qa_pair_id: str
    task: str
    task_type: str
    context_index: int
    query_index: int
    question: str
    question_type: str = ""
    metric_group: str = ""
    sub_dataset: str = ""

    @classmethod
    def from_payload(cls, task: str, task_payload: dict[str, Any], item: dict[str, Any]) -> "Question":
        return cls(
            qa_pair_id=str(item.get("qa_pair_id", "")),
            task=task,
            task_type=str(task_payload.get("task_type", "")),
            context_index=int(item.get("context_index", 0)),
            query_index=int(item.get("query_index", 0)),
            question=str(item.get("question", "")),
            question_type=str(item.get("question_type", "")),
            metric_group=str(item.get("metric_group", "")),
            sub_dataset=str(item.get("sub_dataset", "")),
        )


@dataclass(slots=True)
class MemoryHit:
    task: str
    context_index: int
    chunk_id: str
    score: float
    text: str
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass(slots=True)
class AnswerTrace:
    qa_pair_id: str
    answer: Any
    strategy: str
    confidence: float
    evidence: list[MemoryHit] = field(default_factory=list)
    notes: str = ""
    metadata: dict[str, Any] = field(default_factory=dict)

    def to_submission_item(self) -> dict[str, Any]:
        return {"qa_pair_id": self.qa_pair_id, "answer": self.answer}

    def to_debug_dict(self) -> dict[str, Any]:
        payload = {
            "qa_pair_id": self.qa_pair_id,
            "answer": self.answer,
            "strategy": self.strategy,
            "confidence": self.confidence,
            "notes": self.notes,
            "metadata": self.metadata,
            "evidence": [
                {
                    "task": hit.task,
                    "context_index": hit.context_index,
                    "chunk_id": hit.chunk_id,
                    "score": round(hit.score, 4),
                    "text": hit.text[:700],
                    "metadata": hit.metadata,
                }
                for hit in self.evidence
            ],
        }
        for key in [
            "library_id",
            "scope_type",
            "allowed_sources",
            "evidence_source_paths",
            "isolation_pass",
        ]:
            if key in self.metadata:
                payload[key] = self.metadata[key]
        return payload
