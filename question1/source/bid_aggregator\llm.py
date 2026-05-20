from __future__ import annotations

import json
import re
from typing import Any

import requests

from .config import resolve_llm_api_key


class HackathonLLMClient:
    """Small OpenAI-compatible client for the competition model endpoint."""

    def __init__(
        self,
        *,
        base_url: str,
        api_key: str,
        model: str,
        timeout: int = 45,
        enabled: bool = False,
        stream: bool = True,
        max_tokens: int = 600,
        json_mode: bool = True,
        trust_env: bool = True,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.api_key = re.sub(r"\s+", "", api_key or "")
        self.model = model
        self.timeout = timeout
        self.enabled = enabled and bool(api_key)
        self.stream = stream
        self.max_tokens = max_tokens
        self.json_mode = json_mode
        self.trust_env = trust_env

    @classmethod
    def from_config(cls, config: dict) -> "HackathonLLMClient":
        llm_config = config.get("llm", {}) or {}
        api_key, _ = resolve_llm_api_key(config)
        return cls(
            base_url=llm_config.get("base_url", "http://218.28.9.108:50053/v1"),
            api_key=api_key,
            model=llm_config.get("model", "kimi-k2.6"),
            timeout=int(llm_config.get("timeout", 45)),
            enabled=bool(llm_config.get("enabled", False)),
            stream=bool(llm_config.get("stream", True)),
            max_tokens=int(llm_config.get("max_tokens", 600)),
            json_mode=bool(llm_config.get("json_mode", True)),
            trust_env=bool(llm_config.get("trust_env", False)),
        )

    def chat(
        self,
        messages: list[dict[str, str]],
        *,
        temperature: float = 0.1,
        force_stream: bool | None = None,
        allow_response_format: bool | None = None,
    ) -> str:
        if not self.enabled:
            raise RuntimeError("LLM is disabled or API key is missing")
        use_stream = self.stream if force_stream is None else bool(force_stream)
        use_response_format = self.json_mode if allow_response_format is None else bool(allow_response_format)
        body = {
            "model": self.model,
            "messages": messages,
            "temperature": temperature,
            "stream": use_stream,
            "max_tokens": self.max_tokens,
        }
        if use_response_format:
            body["response_format"] = {"type": "json_object"}
        request_kwargs = {
            "headers": {
                "Content-Type": "application/json",
                "Authorization": f"Bearer {self.api_key}",
            },
            "json": body,
            "timeout": self.timeout,
            "stream": use_stream,
        }
        if self.trust_env:
            response = requests.post(f"{self.base_url}/chat/completions", **request_kwargs)
        else:
            session = requests.Session()
            session.trust_env = False
            response = session.post(f"{self.base_url}/chat/completions", **request_kwargs)
        response.raise_for_status()
        if use_stream:
            streamed_text = _read_stream(response)
            if streamed_text.strip():
                return streamed_text
            fallback = _extract_content_from_response(response)
            if fallback.strip():
                return fallback
            raise RuntimeError("LLM stream returned empty content.")
        fallback = _extract_content_from_response(response)
        if fallback.strip():
            return fallback
        raise RuntimeError("LLM returned empty content.")

    def json_chat(self, messages: list[dict[str, str]], *, temperature: float = 0.1) -> dict[str, Any]:
        attempts = (
            {"force_stream": False, "allow_response_format": True},
            {"force_stream": False, "allow_response_format": False},
            {"force_stream": True, "allow_response_format": False},
        )
        errors: list[str] = []
        for attempt in attempts:
            try:
                content = _call_chat_compat(
                    self,
                    messages,
                    temperature=temperature,
                    force_stream=attempt["force_stream"],
                    allow_response_format=attempt["allow_response_format"],
                )
                return _extract_json(content)
            except Exception as exc:
                errors.append(f"{type(exc).__name__}: {exc}")
        raise RuntimeError("模型响应解析失败；重试均未成功。 " + " | ".join(errors))


def _call_chat_compat(
    client: HackathonLLMClient,
    messages: list[dict[str, str]],
    *,
    temperature: float,
    force_stream: bool,
    allow_response_format: bool,
) -> str:
    try:
        return client.chat(
            messages,
            temperature=temperature,
            force_stream=force_stream,
            allow_response_format=allow_response_format,
        )
    except TypeError as exc:
        if "unexpected keyword argument" not in str(exc):
            raise
        return client.chat(messages, temperature=temperature)


def _extract_json(text: str) -> dict[str, Any]:
    text = text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?", "", text, flags=re.IGNORECASE).strip()
        text = re.sub(r"```$", "", text).strip()
    try:
        return json.loads(text)
    except json.JSONDecodeError as original_error:
        match = re.search(r"\{.*\}", text, flags=re.DOTALL)
        if match:
            try:
                return json.loads(match.group(0))
            except json.JSONDecodeError:
                pass
        salvaged = _salvage_model_json(text)
        if salvaged:
            return salvaged
        raise original_error


def _read_stream(response: requests.Response) -> str:
    chunks: list[str] = []
    for raw_line in response.iter_lines(decode_unicode=False):
        if not raw_line:
            continue
        if isinstance(raw_line, bytes):
            raw_line = raw_line.decode("utf-8", errors="replace")
        line = raw_line.strip()
        if line.startswith("data:"):
            line = line.removeprefix("data:").strip()
        if line == "[DONE]":
            break
        try:
            payload = json.loads(line)
        except json.JSONDecodeError:
            continue
        for choice in payload.get("choices", []):
            delta = choice.get("delta") or {}
            message = choice.get("message") or {}
            content = delta.get("content") or message.get("content") or choice.get("text")
            if content:
                chunks.append(str(content))
    return "".join(chunks)


def _extract_content_from_response(response: requests.Response) -> str:
    try:
        payload = response.json()
    except (AttributeError, ValueError, json.JSONDecodeError):
        payload = None
    if payload is not None:
        content = _extract_content_from_payload(payload)
        if content.strip():
            return content

    text = (getattr(response, "text", "") or "").strip()
    if not text:
        return ""
    try:
        payload = json.loads(text)
    except json.JSONDecodeError:
        # Some compatibility gateways return plain text instead of OpenAI-shaped JSON.
        return text
    return _extract_content_from_payload(payload) or text


def _extract_content_from_payload(payload: Any) -> str:
    if isinstance(payload, dict):
        choices = payload.get("choices")
        if isinstance(choices, list) and choices:
            first = choices[0] or {}
            if isinstance(first, dict):
                message = first.get("message") or {}
                if isinstance(message, dict):
                    content = message.get("content")
                    if isinstance(content, str) and content.strip():
                        return content
                text = first.get("text")
                if isinstance(text, str) and text.strip():
                    return text
        for key in ("output_text", "text", "content", "response"):
            value = payload.get(key)
            if isinstance(value, str) and value.strip():
                return value
            if isinstance(value, list):
                parts = [str(item.get("text", "")) for item in value if isinstance(item, dict)]
                merged = "".join(parts).strip()
                if merged:
                    return merged
    if isinstance(payload, str):
        return payload
    return ""


def _salvage_model_json(text: str) -> dict[str, Any] | None:
    global_insight = _extract_string_field(text, "global_insight")
    records: list[dict[str, Any]] = []
    index_matches = list(re.finditer(r'"index"\s*:\s*(\d+)', text))
    for position, match in enumerate(index_matches):
        start = match.start()
        end = index_matches[position + 1].start() if position + 1 < len(index_matches) else len(text)
        window = text[start:end]
        item: dict[str, Any] = {"index": int(match.group(1))}
        for field in ("core_summary", "risk_insight", "action_suggestion"):
            value = _extract_string_field(window, field)
            if value:
                item[field] = value
        if len(item) > 1:
            records.append(item)
    if not global_insight and not records:
        return None
    return {"global_insight": global_insight or "", "records": records}


def _extract_string_field(text: str, field: str) -> str:
    match = re.search(rf'"{re.escape(field)}"\s*:\s*"((?:\\.|[^"\\])*)"', text, flags=re.DOTALL)
    if not match:
        return ""
    raw = match.group(1)
    try:
        return str(json.loads(f'"{raw}"'))
    except json.JSONDecodeError:
        return raw.replace('\\"', '"').strip()
