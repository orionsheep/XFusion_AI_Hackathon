from __future__ import annotations

import json
import os
import re
import tempfile
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from .models import MoveProposal


LEARNABLE_KEYWORDS = (
    "invoice",
    "receipt",
    "tax",
    "contract",
    "resume",
    "cv",
    "course",
    "lecture",
    "homework",
    "screenshot",
    "meeting",
    "roadmap",
    "report",
)


@dataclass(slots=True)
class RouteMemory:
    keyword: str
    target_dir: str
    confidence: float = 0.72
    accepted_count: int = 1
    rejected_count: int = 0
    last_source: str = ""
    created_at: float = 0.0
    updated_at: float = 0.0

    @classmethod
    def from_dict(cls, keyword: str, data: dict[str, Any]) -> "RouteMemory":
        return cls(
            keyword=_normalize_keyword(data.get("keyword", keyword)),
            target_dir=str(data.get("target_dir", "")),
            confidence=_clamp_confidence(data.get("confidence", 0.72)),
            accepted_count=max(0, int(data.get("accepted_count", 1))),
            rejected_count=max(0, int(data.get("rejected_count", 0))),
            last_source=str(data.get("last_source", "")),
            created_at=_coerce_float(data.get("created_at", 0.0)),
            updated_at=_coerce_float(data.get("updated_at", 0.0)),
        )

    def to_dict(self) -> dict[str, Any]:
        return {
            "keyword": self.keyword,
            "target_dir": self.target_dir,
            "confidence": round(self.confidence, 4),
            "accepted_count": self.accepted_count,
            "rejected_count": self.rejected_count,
            "last_source": self.last_source,
            "created_at": self.created_at,
            "updated_at": self.updated_at,
        }

    def score(self) -> float:
        accepted_boost = min(0.2, self.accepted_count * 0.03)
        rejected_penalty = min(0.3, self.rejected_count * 0.08)
        return _clamp_confidence(self.confidence + accepted_boost - rejected_penalty)


@dataclass(slots=True)
class UserProfile:
    keyword_routes: dict[str, str] = field(default_factory=dict)
    rejected_routes: dict[str, str] = field(default_factory=dict)
    route_memories: dict[str, RouteMemory] = field(default_factory=dict)

    def __post_init__(self) -> None:
        self.keyword_routes = {
            _normalize_keyword(keyword): str(target)
            for keyword, target in self.keyword_routes.items()
            if _normalize_keyword(keyword) and str(target)
        }
        self.rejected_routes = {
            _normalize_keyword(keyword): str(target)
            for keyword, target in self.rejected_routes.items()
            if _normalize_keyword(keyword) and str(target)
        }
        memories: dict[str, RouteMemory] = {}
        for keyword, memory in self.route_memories.items():
            if isinstance(memory, RouteMemory):
                route_memory = memory
            else:
                route_memory = RouteMemory.from_dict(str(keyword), dict(memory))
            route_memory.keyword = _normalize_keyword(route_memory.keyword or keyword)
            if route_memory.keyword and route_memory.target_dir:
                memories[route_memory.keyword] = route_memory
        for keyword, target in self.keyword_routes.items():
            memories.setdefault(keyword, RouteMemory(keyword=keyword, target_dir=target))
        self.route_memories = memories
        self.keyword_routes = {
            keyword: memory.target_dir
            for keyword, memory in sorted(self.route_memories.items())
        }

    @classmethod
    def load(cls, path: str | Path) -> "UserProfile":
        profile_path = Path(path)
        if not profile_path.exists():
            return cls()
        data = json.loads(profile_path.read_text(encoding="utf-8"))
        route_memories = {
            _normalize_keyword(keyword): RouteMemory.from_dict(keyword, memory)
            for keyword, memory in dict(data.get("route_memories", {})).items()
            if isinstance(memory, dict)
        }
        return cls(
            keyword_routes=dict(data.get("keyword_routes", {})),
            rejected_routes=dict(data.get("rejected_routes", {})),
            route_memories=route_memories,
        )

    def save(self, path: str | Path) -> None:
        profile_path = Path(path)
        profile_path.parent.mkdir(parents=True, exist_ok=True)
        payload = json.dumps(self.to_dict(), ensure_ascii=False, indent=2)
        descriptor, temp_path = tempfile.mkstemp(dir=str(profile_path.parent), prefix=f".{profile_path.name}.", suffix=".tmp")
        try:
            with os.fdopen(descriptor, "w", encoding="utf-8") as temp_file:
                temp_file.write(payload)
                temp_file.flush()
                os.fsync(temp_file.fileno())
            os.replace(temp_path, profile_path)
        except BaseException:
            try:
                os.unlink(temp_path)
            except OSError:
                pass
            raise

    def to_dict(self) -> dict[str, Any]:
        return {
            "keyword_routes": dict(sorted(self.keyword_routes.items())),
            "rejected_routes": dict(sorted(self.rejected_routes.items())),
            "route_memories": {
                keyword: memory.to_dict()
                for keyword, memory in sorted(self.route_memories.items())
            },
        }

    def learn_from_acceptance(self, move: MoveProposal) -> None:
        tokens = set(_tokens(move.source))
        learned = 0
        for keyword in LEARNABLE_KEYWORDS:
            if keyword in tokens:
                self.remember_route(keyword, move.target_dir, move.confidence, move.source)
                learned += 1
                if learned >= 3:
                    return

    def remember_route(self, keyword: str, target_dir: str, confidence: float = 0.72, source: str = "") -> None:
        normalized = _normalize_keyword(keyword)
        if not normalized or not target_dir:
            return
        now = time.time()
        existing = self.route_memories.get(normalized)
        if existing:
            existing.target_dir = target_dir
            existing.accepted_count += 1
            existing.confidence = min(0.99, max(existing.confidence, _clamp_confidence(confidence)) + 0.03)
            existing.last_source = source or existing.last_source
            existing.updated_at = now
            memory = existing
        else:
            memory = RouteMemory(
                keyword=normalized,
                target_dir=target_dir,
                confidence=_clamp_confidence(confidence),
                accepted_count=1,
                last_source=source,
                created_at=now,
                updated_at=now,
            )
            self.route_memories[normalized] = memory
        self.keyword_routes[normalized] = memory.target_dir

    def matching_route_memories(self, text: str) -> list[RouteMemory]:
        normalized_text = text.lower()
        matches = [
            memory
            for keyword, memory in self.route_memories.items()
            if keyword and keyword.lower() in normalized_text
        ]
        return sorted(
            matches,
            key=lambda memory: (memory.score(), memory.accepted_count, memory.updated_at, memory.keyword),
            reverse=True,
        )


def _tokens(text: str) -> list[str]:
    return [match.group(0).lower() for match in re.finditer(r"[A-Za-z][A-Za-z0-9]{1,}", text)]


def _normalize_keyword(value: Any) -> str:
    return str(value or "").strip().lower()


def _clamp_confidence(value: Any) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError):
        number = 0.72
    return max(0.0, min(0.99, number))


def _coerce_float(value: Any) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return 0.0
