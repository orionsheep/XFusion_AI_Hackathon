from __future__ import annotations

import json
import time
from typing import Any, Callable

import httpx


HttpPost = Callable[..., Any]


class OpenAICompatibleClient:
    def __init__(
        self,
        http_post: HttpPost | None = None,
        timeout_seconds: float = 120.0,
        max_retries: int = 0,
        retry_base_seconds: float = 0.5,
    ) -> None:
        self.http_post = http_post or _httpx_post_without_env_proxy
        self.timeout_seconds = timeout_seconds
        self.max_retries = max(0, int(max_retries))
        self.retry_base_seconds = max(0.0, float(retry_base_seconds))

    def complete(
        self,
        *,
        base_url: str,
        api_key: str,
        model: str,
        messages: list[dict[str, str]],
        stream: bool = False,
        temperature: float = 0.1,
        timeout_seconds: float | None = None,
        max_retries: int | None = None,
        retry_base_seconds: float | None = None,
    ) -> str:
        if not base_url.strip():
            raise ValueError("LLM base URL is required.")
        if not api_key.strip():
            raise ValueError("LLM API key is required.")
        if not model.strip():
            raise ValueError("LLM model is required.")

        response = self._post_with_retry(
            f"{base_url.rstrip('/')}/chat/completions",
            json={
                "model": model,
                "messages": messages,
                "stream": stream,
                "temperature": temperature,
            },
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {api_key}",
            },
            timeout=self.timeout_seconds if timeout_seconds is None else max(1.0, float(timeout_seconds)),
            max_retries=self.max_retries if max_retries is None else max(0, int(max_retries)),
            retry_base_seconds=(
                self.retry_base_seconds if retry_base_seconds is None else max(0.0, float(retry_base_seconds))
            ),
        )
        if stream:
            return _parse_streaming_response(response)
        return _parse_json_response(response.json())

    def _post_with_retry(
        self,
        url: str,
        *,
        max_retries: int | None = None,
        retry_base_seconds: float | None = None,
        **kwargs: Any,
    ) -> Any:
        last_error: Exception | None = None
        retry_budget = self.max_retries if max_retries is None else max_retries
        retry_delay = self.retry_base_seconds if retry_base_seconds is None else retry_base_seconds
        for attempt in range(retry_budget + 1):
            try:
                response = self.http_post(url, **kwargs)
                response.raise_for_status()
                return response
            except Exception as exc:  # noqa: BLE001 - model gateways commonly raise transport-specific errors.
                last_error = exc
                if attempt >= retry_budget:
                    break
                if retry_delay:
                    time.sleep(retry_delay * (2**attempt))
        if last_error is not None:
            raise last_error
        raise RuntimeError("LLM request failed without an exception.")


def _httpx_post_without_env_proxy(url: str, **kwargs: Any) -> httpx.Response:
    kwargs.setdefault("trust_env", False)
    return httpx.post(url, **kwargs)


def _parse_json_response(payload: dict[str, Any]) -> str:
    choices = payload.get("choices") or []
    if not choices:
        return ""
    first = choices[0] or {}
    message = first.get("message") or {}
    delta = first.get("delta") or {}
    return str(message.get("content") or delta.get("content") or "").strip()


def _parse_streaming_response(response: Any) -> str:
    parts: list[str] = []
    for raw_line in response.iter_lines():
        line = raw_line.decode("utf-8", errors="ignore") if isinstance(raw_line, bytes) else str(raw_line)
        line = line.strip()
        if not line or not line.startswith("data:"):
            continue
        data = line.removeprefix("data:").strip()
        if data == "[DONE]":
            break
        try:
            payload = json.loads(data)
        except json.JSONDecodeError:
            continue
        content = _parse_json_response(payload)
        if content:
            parts.append(content)
    return "".join(parts).strip()
