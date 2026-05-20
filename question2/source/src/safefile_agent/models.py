from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Any


@dataclass(slots=True)
class FileSnapshot:
    relative_path: str
    absolute_path: Path
    name: str
    extension: str
    category: str
    mime_type: str
    size_bytes: int
    modified_at: float
    accessed_at: float
    created_at: float
    sha256: str
    content_preview: str = ""
    signals: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "relative_path": self.relative_path,
            "absolute_path": str(self.absolute_path),
            "name": self.name,
            "extension": self.extension,
            "category": self.category,
            "mime_type": self.mime_type,
            "size_bytes": self.size_bytes,
            "modified_at": self.modified_at,
            "accessed_at": self.accessed_at,
            "created_at": self.created_at,
            "sha256": self.sha256,
            "content_preview": self.content_preview,
            "signals": list(self.signals),
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "FileSnapshot":
        return cls(
            relative_path=data["relative_path"],
            absolute_path=Path(data["absolute_path"]),
            name=data["name"],
            extension=data["extension"],
            category=data["category"],
            mime_type=data.get("mime_type", ""),
            size_bytes=int(data["size_bytes"]),
            modified_at=float(data["modified_at"]),
            accessed_at=float(data["accessed_at"]),
            created_at=float(data["created_at"]),
            sha256=data.get("sha256", ""),
            content_preview=data.get("content_preview", ""),
            signals=list(data.get("signals", [])),
        )


@dataclass(slots=True)
class DirectoryAnalysis:
    root: Path
    files: list[FileSnapshot]
    summary: dict[str, Any]

    def to_dict(self) -> dict[str, Any]:
        return {
            "root": str(self.root),
            "files": [item.to_dict() for item in self.files],
            "summary": self.summary,
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "DirectoryAnalysis":
        return cls(
            root=Path(data["root"]),
            files=[FileSnapshot.from_dict(item) for item in data.get("files", [])],
            summary=dict(data.get("summary", {})),
        )


@dataclass(slots=True)
class MoveProposal:
    source: str
    target_dir: str
    target_name: str
    category: str
    confidence: float
    risk_level: str
    reasons: list[str]
    flags: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "source": self.source,
            "target_dir": self.target_dir,
            "target_name": self.target_name,
            "category": self.category,
            "confidence": self.confidence,
            "risk_level": self.risk_level,
            "reasons": list(self.reasons),
            "flags": list(self.flags),
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "MoveProposal":
        return cls(
            source=data["source"],
            target_dir=data["target_dir"],
            target_name=data["target_name"],
            category=data["category"],
            confidence=float(data["confidence"]),
            risk_level=data["risk_level"],
            reasons=list(data.get("reasons", [])),
            flags=list(data.get("flags", [])),
        )


@dataclass(slots=True)
class OrganizationPlan:
    root: Path
    moves: list[MoveProposal]
    safety_notes: list[str] = field(default_factory=list)
    insights: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "root": str(self.root),
            "moves": [move.to_dict() for move in self.moves],
            "safety_notes": list(self.safety_notes),
            "insights": list(self.insights),
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "OrganizationPlan":
        return cls(
            root=Path(data["root"]),
            moves=[MoveProposal.from_dict(item) for item in data.get("moves", [])],
            safety_notes=list(data.get("safety_notes", [])),
            insights=list(data.get("insights", [])),
        )


@dataclass(slots=True)
class FileOperation:
    source: str
    destination: str
    status: str
    reason: str = ""

    def to_dict(self) -> dict[str, str]:
        return {
            "source": self.source,
            "destination": self.destination,
            "status": self.status,
            "reason": self.reason,
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "FileOperation":
        return cls(
            source=data["source"],
            destination=data["destination"],
            status=data["status"],
            reason=data.get("reason", ""),
        )


@dataclass(slots=True)
class ExecutionResult:
    executed: bool
    run_id: str
    operations: list[FileOperation]
    log_path: Path | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "executed": self.executed,
            "run_id": self.run_id,
            "operations": [operation.to_dict() for operation in self.operations],
            "log_path": str(self.log_path) if self.log_path else None,
        }

