from __future__ import annotations

"""Client for OpenAI-compatible judge backends plus structured local caching."""

import hashlib
import json
import threading
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse
from urllib import error, request

from scorer.config.judge_config import JudgeConfig


class JudgeClient:
    def __init__(self, config: JudgeConfig) -> None:
        self.config = config
        self.provider = config.provider
        self.model = config.model
        self.cache_dir = Path(config.cache_dir)
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self._cache_locks: dict[str, threading.Lock] = {}
        self._cache_locks_guard = threading.Lock()

    def _cache_lock_for(self, cache_path: Path) -> threading.Lock:
        cache_key = str(cache_path.resolve())
        with self._cache_locks_guard:
            lock = self._cache_locks.get(cache_key)
            if lock is None:
                lock = threading.Lock()
                self._cache_locks[cache_key] = lock
            return lock

    def _cache_path(self, prompt: str) -> Path:
        digest = hashlib.sha256(prompt.encode("utf-8")).hexdigest()
        return self.cache_dir / f"{digest}.json"

    def _sanitize_segment(self, value: str | None, default: str) -> str:
        raw = (value or "").strip()
        if not raw:
            return default
        sanitized = "".join(char if char.isalnum() or char in {"-", "_"} else "_" for char in raw)
        sanitized = sanitized.strip("._")
        return sanitized or default

    def _build_structured_cache_path(self, cache_context: dict[str, object]) -> Path:
        # Cache files are grouped by submission and task so humans can inspect them easily.
        submission_name = self._sanitize_segment(
            str(cache_context.get("submission_name") or cache_context.get("team_id") or ""),
            "unknown_submission",
        )
        task_type = self._sanitize_segment(str(cache_context.get("task_type") or ""), "unknown_task")
        sub_dataset = self._sanitize_segment(str(cache_context.get("sub_dataset") or ""), "default")
        metric_name = self._sanitize_segment(str(cache_context.get("metric_name") or ""), "llm_judge")
        type_dir = self.cache_dir / submission_name / f"{task_type}__{sub_dataset}"
        type_dir.mkdir(parents=True, exist_ok=True)
        return type_dir / f"{metric_name}.json"

    def _load_structured_cache(self, cache_path: Path) -> dict[str, object]:
        if not cache_path.exists():
            return {"entries": []}
        content = cache_path.read_text(encoding="utf-8").strip()
        if not content:
            return {"entries": []}
        try:
            payload = json.loads(content)
        except json.JSONDecodeError:
            return {"entries": []}
        if not isinstance(payload, dict):
            return {"entries": []}
        entries = payload.get("entries")
        if not isinstance(entries, list):
            payload["entries"] = []
        return payload

    def _lookup_structured_cache(
        self,
        cache_path: Path,
        prompt_hash: str,
    ) -> str | None:
        with self._cache_lock_for(cache_path):
            payload = self._load_structured_cache(cache_path)
            entries = payload.get("entries", [])
            if not isinstance(entries, list):
                return None
            for entry in entries:
                if not isinstance(entry, dict):
                    continue
                if entry.get("prompt_hash") != prompt_hash:
                    continue
                response_text = entry.get("response_text")
                if not isinstance(response_text, str):
                    continue
                # Old cache entries may keep raw model text; normalize once when we hit them.
                normalized = self._normalize_judge_response(response_text)
                if normalized != response_text:
                    entry["response_text"] = normalized
                    try:
                        entry["response_json"] = json.loads(normalized)
                    except json.JSONDecodeError:
                        entry.pop("response_json", None)
                    cache_path.write_text(
                        json.dumps(payload, ensure_ascii=False, indent=2),
                        encoding="utf-8",
                    )
                return normalized
        return None

    def _write_structured_cache(
        self,
        cache_path: Path,
        prompt_hash: str,
        response_text: str,
        cache_context: dict[str, object],
    ) -> None:
        with self._cache_lock_for(cache_path):
            payload = self._load_structured_cache(cache_path)
            payload.update(
                {
                    "submission_name": cache_context.get("submission_name", "unknown_submission"),
                    "team_id": cache_context.get("team_id", cache_context.get("submission_name", "unknown_submission")),
                    "task_type": cache_context.get("task_type", "unknown_task"),
                    "sub_dataset": cache_context.get("sub_dataset", "default"),
                    "metric_name": cache_context.get("metric_name", "llm_judge"),
                }
            )
            entries = payload.setdefault("entries", [])
            if not isinstance(entries, list):
                entries = []
                payload["entries"] = entries

            entry = {
                "prompt_hash": prompt_hash,
                "qa_pair_id": cache_context.get("qa_pair_id"),
                "question_type": cache_context.get("question_type"),
                "question": cache_context.get("question"),
                "prediction": cache_context.get("prediction"),
                "ground_truth": cache_context.get("ground_truth"),
                "prediction_variant": cache_context.get("prediction_variant", "raw"),
                "cached_at": datetime.now(timezone.utc).isoformat(),
                "response_text": response_text,
            }
            try:
                entry["response_json"] = json.loads(response_text)
            except json.JSONDecodeError:
                pass

            for index, existing in enumerate(entries):
                if isinstance(existing, dict) and existing.get("prompt_hash") == prompt_hash:
                    entries[index] = entry
                    break
            else:
                entries.append(entry)

            cache_path.write_text(
                json.dumps(payload, ensure_ascii=False, indent=2),
                encoding="utf-8",
            )

    def judge(self, prompt: str, cache_context: dict[str, object] | None = None) -> str:
        prompt_hash = hashlib.sha256(prompt.encode("utf-8")).hexdigest()
        cache_path = self._build_structured_cache_path(cache_context) if cache_context else self._cache_path(prompt)
        if self.config.resume_from_cache and cache_context is not None:
            cached = self._lookup_structured_cache(cache_path, prompt_hash)
            if cached is not None:
                return cached
        if self.config.resume_from_cache and cache_context is None and cache_path.exists():
            cached = cache_path.read_text(encoding="utf-8")
            normalized = self._normalize_judge_response(cached)
            if normalized != cached:
                cache_path.write_text(normalized, encoding="utf-8")
            return normalized

        if self.provider not in {"openai", "openai_compatible"}:
            raise NotImplementedError(f"Judge provider `{self.provider}` is not supported yet.")

        response_text = self._judge_openai(prompt)
        if cache_context is not None:
            self._write_structured_cache(cache_path, prompt_hash, response_text, cache_context)
        else:
            cache_path.write_text(response_text, encoding="utf-8")
        return response_text

    def _extract_first_json_object(self, text: str) -> str | None:
        start = text.find("{")
        while start != -1:
            depth = 0
            in_string = False
            escaped = False
            for index in range(start, len(text)):
                char = text[index]
                if in_string:
                    if escaped:
                        escaped = False
                    elif char == "\\":
                        escaped = True
                    elif char == '"':
                        in_string = False
                    continue
                if char == '"':
                    in_string = True
                    continue
                if char == "{":
                    depth += 1
                elif char == "}":
                    depth -= 1
                    if depth == 0:
                        candidate = text[start : index + 1]
                        try:
                            json.loads(candidate)
                        except json.JSONDecodeError:
                            break
                        return candidate
            start = text.find("{", start + 1)
        return None

    def _normalize_judge_response(self, response_text: str) -> str:
        stripped = response_text.strip()
        if not stripped:
            return stripped

        try:
            json.loads(stripped)
            return stripped
        except json.JSONDecodeError:
            # Some providers prepend thinking text before the final JSON block.
            extracted = self._extract_first_json_object(stripped)
            if extracted is not None:
                return extracted
            return stripped

    def _resolve_chat_completions_url(self) -> str:
        base_url = (self.config.base_url or "").strip()
        if not base_url:
            return "https://api.openai.com/v1/chat/completions"

        parsed = urlparse(base_url)
        path = parsed.path.rstrip("/")
        if path.endswith("/chat/completions"):
            return base_url.rstrip("/")
        if path.endswith("/v1"):
            return f"{base_url.rstrip('/')}/chat/completions"
        return base_url

    def _build_openai_payload(self, prompt: str) -> dict[str, object]:
        payload: dict[str, object] = {
            "model": self.model,
            "temperature": 0,
            "response_format": {"type": "json_object"},
            "messages": [
                {
                    "role": "system",
                    "content": (
                        # Keep the contract narrow so downstream parsing stays stable.
                        "You are a precise evaluation assistant. "
                        "Return only a compact JSON object. "
                        "Do not output chain-of-thought or hidden reasoning."
                    ),
                },
                {"role": "user", "content": prompt},
            ],
        }
        payload.update(self.config.extra_body)
        return payload

    def _build_openai_headers(self, api_key: str) -> dict[str, str]:
        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
        }
        headers.update(self.config.extra_headers)
        return headers

    def _judge_openai(self, prompt: str) -> str:
        api_key = self.config.resolve_api_key()
        base_url = self._resolve_chat_completions_url()
        payload = self._build_openai_payload(prompt)
        data = json.dumps(payload).encode("utf-8")
        request_obj = request.Request(
            base_url,
            data=data,
            headers=self._build_openai_headers(api_key),
            method="POST",
        )

        last_error: Exception | None = None
        for _ in range(max(self.config.max_retries, 1)):
            try:
                with request.urlopen(request_obj, timeout=self.config.timeout_seconds) as response:
                    body = json.loads(response.read().decode("utf-8"))
                return self._normalize_judge_response(str(body["choices"][0]["message"]["content"]))
            except (error.URLError, error.HTTPError, KeyError, IndexError, json.JSONDecodeError) as exc:
                last_error = exc

        raise RuntimeError(f"Judge request failed after retries: {last_error}")
