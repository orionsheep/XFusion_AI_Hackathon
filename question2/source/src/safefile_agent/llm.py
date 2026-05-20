from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Any


DEFAULT_LLM_BASE_URL = "http://218.28.9.108:50053/v1"
DEFAULT_LLM_MODEL = "xfusion/DeepSeek-V4-Flash"
ENV_API_KEY = "SAFEFILE_LLM_API_KEY"
ENV_BASE_URL = "SAFEFILE_LLM_BASE_URL"
ENV_MODEL = "SAFEFILE_LLM_MODEL"
JSON_OBJECT_RESPONSE_FORMAT = {"type": "json_object"}


@dataclass(slots=True)
class LLMConfig:
    base_url: str = DEFAULT_LLM_BASE_URL
    model: str = DEFAULT_LLM_MODEL
    api_key: str = ""
    enabled: bool = False

    def status(self) -> dict[str, Any]:
        return {
            "enabled": self.enabled and bool(self.api_key),
            "base_url": self.base_url,
            "model": self.model,
            "api_key": "已配置" if self.api_key else "未配置",
        }

    def to_file_dict(self) -> dict[str, Any]:
        return {
            "base_url": self.base_url,
            "model": self.model,
            "api_key": self.api_key,
            "enabled": self.enabled,
        }


def default_config_path() -> Path:
    return Path.cwd() / ".safefile_agent" / "llm_config.json"


def load_llm_config(path: str | Path | None = None) -> LLMConfig:
    config_path = Path(path) if path else default_config_path()
    data: dict[str, Any] = {}
    if config_path.exists():
        data = json.loads(config_path.read_text(encoding="utf-8"))
    base_url = os.environ.get(ENV_BASE_URL) or str(data.get("base_url") or DEFAULT_LLM_BASE_URL)
    model = os.environ.get(ENV_MODEL) or str(data.get("model") or DEFAULT_LLM_MODEL)
    api_key = os.environ.get(ENV_API_KEY) or str(data.get("api_key") or "")
    enabled = bool(data.get("enabled", True)) or bool(api_key)
    return LLMConfig(base_url=base_url.rstrip("/"), model=model, api_key=api_key, enabled=enabled)


def llm_config_from_payload(payload: dict[str, Any], path: str | Path | None = None) -> LLMConfig:
    config_path = Path(payload.get("config_path") or path or default_config_path())
    current = load_llm_config(config_path) if config_path.exists() else LLMConfig()
    api_key = str(payload.get("api_key") or current.api_key).strip()
    return LLMConfig(
        base_url=str(payload.get("base_url") or current.base_url or DEFAULT_LLM_BASE_URL).strip().rstrip("/"),
        model=str(payload.get("model") or current.model or DEFAULT_LLM_MODEL).strip(),
        api_key=api_key,
        enabled=bool(payload.get("enabled", current.enabled or bool(api_key))),
    )


def save_llm_config(payload: dict[str, Any], path: str | Path | None = None) -> LLMConfig:
    config_path = Path(payload.get("config_path") or path or default_config_path())
    config = llm_config_from_payload(payload, config_path)
    config_path.parent.mkdir(parents=True, exist_ok=True)
    config_path.write_text(json.dumps(config.to_file_dict(), ensure_ascii=False, indent=2), encoding="utf-8")
    return config


class OpenAICompatibleLLM:
    def __init__(self, config: LLMConfig, timeout: float = 12.0) -> None:
        self.config = config
        self.timeout = timeout

    def chat_json(
        self,
        messages: list[dict[str, str]],
        temperature: float = 0.1,
        max_tokens: int | None = 1200,
    ) -> dict[str, Any]:
        if not self.config.enabled or not self.config.api_key:
            raise RuntimeError("LLM API key is not configured.")
        payload = {
            "model": self.config.model,
            "messages": messages,
            "temperature": temperature,
            "stream": False,
            "response_format": JSON_OBJECT_RESPONSE_FORMAT,
        }
        if max_tokens is not None:
            payload["max_tokens"] = max_tokens
        try:
            data = self._send_chat_request(payload)
        except RuntimeError as exc:
            if not _looks_like_unsupported_response_format(str(exc)):
                raise
            payload.pop("response_format", None)
            data = self._send_chat_request(payload)
        content = data["choices"][0]["message"]["content"]
        return _parse_json_object(content)

    def _send_chat_request(self, payload: dict[str, Any]) -> dict[str, Any]:
        request = urllib.request.Request(
            f"{self.config.base_url}/chat/completions",
            data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {self.config.api_key}",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=self.timeout) as response:
                return json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="ignore")
            raise RuntimeError(f"LLM HTTP {exc.code}: {detail}") from exc


def test_llm_connection(config: LLMConfig, timeout: float = 20.0) -> dict[str, Any]:
    started = time.perf_counter()
    status = config.status()
    try:
        result = OpenAICompatibleLLM(config, timeout=timeout).chat_json(
            [
                {"role": "system", "content": "Return JSON only."},
                {"role": "user", "content": 'Return exactly {"ok":true,"label":"safefile-smoke"}.'},
            ],
            temperature=0,
            max_tokens=80,
        )
    except Exception as exc:
        return {
            "ok": False,
            "status": status,
            "latency_ms": int((time.perf_counter() - started) * 1000),
            "error": str(exc),
        }
    return {
        "ok": result.get("ok") is True,
        "status": status,
        "latency_ms": int((time.perf_counter() - started) * 1000),
        "result": {
            "ok": result.get("ok") is True,
            "label": result.get("label", ""),
        },
    }


test_llm_connection.__test__ = False


def _parse_json_object(content: str) -> dict[str, Any]:
    text = content.strip()
    if text.startswith("```"):
        text = text.strip("`")
        if text.lower().startswith("json"):
            text = text[4:].strip()
    start = text.find("{")
    end = text.rfind("}")
    if start >= 0 and end >= start:
        text = text[start : end + 1]
    return json.loads(text)


def _looks_like_unsupported_response_format(error: str) -> bool:
    lowered = error.lower()
    return "response_format" in lowered and any(token in lowered for token in ("unsupported", "unknown", "invalid", "not support"))
