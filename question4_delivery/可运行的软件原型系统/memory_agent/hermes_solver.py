from __future__ import annotations

import json
import re
from typing import Any, Protocol

from .hermes_client import HermesAPIError, HermesChatClient
from .memory_store import MemoryStore
from .models import AnswerTrace, MemoryHit, Question


class _FallbackSolver(Protocol):
    def solve(self, question: Question) -> AnswerTrace:
        ...


TASK_GUIDANCE = {
    "accurate_retrieval": "Find the exact field value in the evidence. Prefer short names, rooms, equipment, times, or labels.",
    "conflict_resolution": "Resolve updates by version order. Prefer final/current values; explicitly ignore superseded old values.",
    "long_range_understanding": "Synthesize the requested summary from distributed evidence. Keep facts grounded in the evidence.",
    "test_time_learning": "Infer the label or rule learned in the context, then apply it to the query case.",
}


class HermesMemorySolver:
    """LLM-backed memory solver using the vendored Hermes/OpenAI-compatible stack."""

    def __init__(
        self,
        store: MemoryStore,
        *,
        client: HermesChatClient | None = None,
        fallback: _FallbackSolver | None = None,
        raise_on_error: bool = False,
    ) -> None:
        self.store = store
        self.client = client or HermesChatClient()
        self.fallback = fallback
        self.raise_on_error = raise_on_error
        self.top_k = self.client.config.top_k
        self.max_context_chars = self.client.config.max_context_chars

    def solve(self, question: Question) -> AnswerTrace:
        hits = self.store.search(
            question.question,
            task=question.task,
            context_index=question.context_index,
            top_k=self.top_k,
        )
        messages = self._build_messages(question, hits)
        try:
            answer, raw = self._complete_with_parse_retry(messages)
            return AnswerTrace(
                qa_pair_id=question.qa_pair_id,
                answer=answer,
                strategy="hermes_llm_memory_agent",
                confidence=0.86,
                evidence=hits,
                notes=f"model={self.client.config.model}; raw={raw[:500]}",
                metadata={
                    "hermes_model": self.client.config.model,
                    "hermes_base_url": self.client.config.base_url,
                    "top_k": self.top_k,
                    "max_context_chars": self.max_context_chars,
                },
            )
        except (HermesAPIError, ValueError, json.JSONDecodeError) as exc:
            if self.raise_on_error:
                raise
            if self.fallback is not None:
                traced = self.fallback.solve(question)
                traced.strategy = f"hermes_fallback::{traced.strategy}"
                traced.notes = f"Hermes call failed: {exc}"
                traced.metadata.update(
                    {
                        "fallback_reason": str(exc),
                        "hermes_model": self.client.config.model,
                        "hermes_base_url": self.client.config.base_url,
                    }
                )
                return traced
            return AnswerTrace(
                qa_pair_id=question.qa_pair_id,
                answer=[""],
                strategy="hermes_error",
                confidence=0.0,
                evidence=hits,
                notes=str(exc),
                metadata={
                    "fallback_reason": str(exc),
                    "hermes_model": self.client.config.model,
                    "hermes_base_url": self.client.config.base_url,
                },
            )

    def _build_messages(self, question: Question, hits: list[MemoryHit]) -> list[dict[str, str]]:
        system = (
            "You are Hermes Memory Agent for AI Hackathon Task 4. "
            "Answer ONLY from the supplied evidence. "
            "Return strictly valid JSON with this exact schema: "
            '{"answer": ["one or more concise answer strings"]}. '
            "Do not include markdown, explanations, citations, or extra keys. "
            "If the answer is a single value, still return it as a one-item array."
        )
        evidence = self._format_evidence(hits)
        user = f"""Task: {question.task}
Task type: {question.task_type}
Question type: {question.question_type}
Metric group: {question.metric_group}
Context index: {question.context_index}
QA pair id: {question.qa_pair_id}

Task-specific guidance:
{TASK_GUIDANCE.get(question.task, "Use retrieval evidence to answer precisely.")}

Question:
{question.question}

Evidence:
{evidence}

Return JSON now."""
        return [{"role": "system", "content": system}, {"role": "user", "content": user}]

    def _format_evidence(self, hits: list[MemoryHit]) -> str:
        parts: list[str] = []
        used = 0
        for index, hit in enumerate(hits, start=1):
            source = hit.metadata.get("source_path", "")
            text = re.sub(r"\s+", " ", hit.text).strip()
            block = (
                f"[{index}] task={hit.task}; context={hit.context_index}; "
                f"chunk={hit.chunk_id}; score={hit.score:.4f}; source={source}\n{text}"
            )
            if used + len(block) > self.max_context_chars:
                remaining = max(self.max_context_chars - used, 0)
                if remaining > 200:
                    parts.append(block[:remaining])
                break
            parts.append(block)
            used += len(block)
        return "\n\n".join(parts) if parts else "No evidence retrieved."

    def _parse_answer(self, raw: str) -> list[str]:
        raw = raw.strip()
        if not raw:
            raise ValueError("Hermes model returned empty content.")
        payload = self._load_json_object(raw)
        answer = payload.get("answer")
        if isinstance(answer, str):
            answer_list = [answer]
        elif isinstance(answer, list):
            answer_list = [str(item) for item in answer if str(item).strip()]
        else:
            raise ValueError(f"Missing JSON answer array in model output: {raw[:300]}")
        if not answer_list:
            raise ValueError(f"Empty answer array in model output: {raw[:300]}")
        return [item.strip() for item in answer_list]

    def _complete_with_parse_retry(self, messages: list[dict[str, str]]) -> tuple[list[str], str]:
        last_error: Exception | None = None
        raw = ""
        current_messages = messages
        for attempt in range(self.client.config.parse_retries + 1):
            raw = self.client.complete(current_messages, response_format_json=True)
            try:
                return self._parse_answer(raw), raw
            except (ValueError, json.JSONDecodeError) as exc:
                last_error = exc
                if attempt >= self.client.config.parse_retries:
                    break
                current_messages = [
                    *messages,
                    {"role": "assistant", "content": raw[:2000]},
                    {
                        "role": "user",
                        "content": (
                            "The previous response was not accepted by the parser. "
                            "Return only valid JSON with exactly this schema and no markdown: "
                            '{"answer":["concise answer"]}'
                        ),
                    },
                ]
        raise ValueError(f"Invalid Hermes JSON after parse retry: {last_error}") from last_error

    def _load_json_object(self, raw: str) -> dict[str, Any]:
        raw = self._strip_markdown(raw)
        try:
            data = json.loads(raw)
        except json.JSONDecodeError:
            data = self._extract_json_object(raw)
        if not isinstance(data, dict):
            raise ValueError("Model output JSON is not an object.")
        return data

    def _strip_markdown(self, raw: str) -> str:
        text = raw.strip()
        text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.I)
        text = re.sub(r"\s*```$", "", text)
        return text.strip()

    def _extract_json_object(self, raw: str) -> dict[str, Any]:
        decoder = json.JSONDecoder()
        for match in re.finditer(r"\{", raw):
            try:
                data, _end = decoder.raw_decode(raw[match.start():])
            except json.JSONDecodeError:
                continue
            if isinstance(data, dict):
                return data
        raise json.JSONDecodeError("No JSON object found in Hermes output.", raw, 0)
