from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any


DEFAULT_HERMES_BASE_URL = "http://218.28.9.108:50053/v1"
DEFAULT_HERMES_MODEL = "qwen3.6-max-preview"
DEFAULT_CONFIG_PATH = Path(__file__).resolve().parents[1] / "configs" / "hermes_api.yaml"


class HermesAPIError(RuntimeError):
    """Raised when the OpenAI-compatible competition API cannot complete."""


@dataclass(slots=True)
class HermesClientConfig:
    base_url: str = DEFAULT_HERMES_BASE_URL
    model: str = DEFAULT_HERMES_MODEL
    api_key: str = ""
    api_key_env: str = "HERMES_API_KEY"
    timeout_seconds: int = 180
    max_retries: int = 2
    stream: bool = True
    temperature: float = 0.0
    top_k: int = 8
    max_context_chars: int = 18000
    parse_retries: int = 1
    extra_body: dict[str, Any] = field(default_factory=dict)

    @classmethod
    def from_env(cls) -> "HermesClientConfig":
        config_path = Path(os.getenv("HERMES_CONFIG", str(DEFAULT_CONFIG_PATH))).expanduser()
        data = _load_yaml_config(config_path)
        auth = _as_dict(data.get("auth"))
        runtime = _as_dict(data.get("runtime"))
        request = _as_dict(data.get("request"))
        api_key_env = os.getenv("HERMES_API_KEY_ENV", str(auth.get("api_key_env") or "HERMES_API_KEY"))
        extra_body = _as_dict(request.get("extra_body") or data.get("extra_body"))
        return cls(
            base_url=os.getenv("HERMES_BASE_URL", str(data.get("base_url") or DEFAULT_HERMES_BASE_URL)).rstrip("/"),
            model=os.getenv("HERMES_MODEL", str(data.get("model") or DEFAULT_HERMES_MODEL)),
            api_key=os.getenv(api_key_env, ""),
            api_key_env=api_key_env,
            timeout_seconds=_env_int("HERMES_TIMEOUT_SECONDS", runtime.get("timeout_seconds"), 180),
            max_retries=_env_int("HERMES_MAX_RETRIES", runtime.get("max_retries"), 2),
            stream=_env_bool("HERMES_STREAM", runtime.get("stream"), True),
            temperature=_env_float("HERMES_TEMPERATURE", runtime.get("temperature"), 0.0),
            top_k=_env_int("HERMES_TOP_K", runtime.get("top_k"), 8),
            max_context_chars=_env_int("HERMES_CONTEXT_CHARS", runtime.get("max_context_chars"), 18000),
            parse_retries=_env_int("HERMES_PARSE_RETRIES", runtime.get("parse_retries"), 1),
            extra_body=extra_body,
        )

    @property
    def chat_completions_url(self) -> str:
        if self.base_url.endswith("/chat/completions"):
            return self.base_url
        return f"{self.base_url}/chat/completions"

    def public_dict(self) -> dict[str, Any]:
        return {
            "base_url": self.base_url,
            "model": self.model,
            "api_key_env": self.api_key_env,
            "api_key_configured": bool(self.api_key),
            "timeout_seconds": self.timeout_seconds,
            "max_retries": self.max_retries,
            "parse_retries": self.parse_retries,
            "stream": self.stream,
            "top_k": self.top_k,
            "max_context_chars": self.max_context_chars,
        }


class HermesChatClient:
    """Small OpenAI-compatible client for the competition endpoint.

    Hermes Agent itself is vendored under ``vendor/hermes-agent`` and uses the
    same OpenAI chat-completions wire format for custom providers.  This client
    keeps the benchmark runner lightweight: no extra SDK install is required on
    the judge machine, while the request shape remains Hermes/OpenAI-compatible.
    """

    def __init__(self, config: HermesClientConfig | None = None) -> None:
        self.config = config or HermesClientConfig.from_env()

    def complete(self, messages: list[dict[str, str]], *, response_format_json: bool = True) -> str:
        if not self.config.api_key:
            raise HermesAPIError("Missing HERMES_API_KEY environment variable.")

        body: dict[str, Any] = {
            "model": self.config.model,
            "messages": messages,
            "temperature": self.config.temperature,
            "stream": self.config.stream,
        }
        if response_format_json:
            body["response_format"] = {"type": "json_object"}
        body.update(self.config.extra_body)

        last_error: Exception | None = None
        for attempt in range(self.config.max_retries + 1):
            try:
                return self._request(body)
            except Exception as exc:  # noqa: BLE001 - normalize any transport failure.
                last_error = exc
                if attempt >= self.config.max_retries:
                    break
                time.sleep(min(2 ** attempt, 8))
        raise HermesAPIError(str(last_error)) from last_error

    def _request(self, body: dict[str, Any]) -> str:
        payload = json.dumps(body, ensure_ascii=False).encode("utf-8")
        req = urllib.request.Request(
            self.config.chat_completions_url,
            data=payload,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {self.config.api_key}",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=self.config.timeout_seconds) as resp:
                if body.get("stream"):
                    return self._read_sse(resp)
                data = json.loads(resp.read().decode("utf-8"))
                return self._extract_non_stream_content(data)
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")
            raise HermesAPIError(f"HTTP {exc.code}: {detail[:800]}") from exc

    def _read_sse(self, resp: Any) -> str:
        chunks: list[str] = []
        for raw in resp:
            line = raw.decode("utf-8", errors="replace").strip()
            if not line or not line.startswith("data:"):
                continue
            data_text = line[5:].strip()
            if data_text == "[DONE]":
                break
            try:
                data = json.loads(data_text)
            except json.JSONDecodeError:
                continue
            choice = (data.get("choices") or [{}])[0]
            delta = choice.get("delta") or {}
            content = delta.get("content")
            if content:
                chunks.append(content)
        return "".join(chunks).strip()

    def _extract_non_stream_content(self, data: dict[str, Any]) -> str:
        choice = (data.get("choices") or [{}])[0]
        message = choice.get("message") or {}
        content = message.get("content")
        if isinstance(content, str):
            return content.strip()
        return ""


def _load_yaml_config(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {}
    try:
        import yaml
    except ImportError:
        return {}
    with path.open("r", encoding="utf-8") as file:
        data = yaml.safe_load(file) or {}
    return data if isinstance(data, dict) else {}


def _as_dict(value: Any) -> dict[str, Any]:
    return value if isinstance(value, dict) else {}


def _env_int(name: str, configured: Any, default: int) -> int:
    raw = os.getenv(name)
    if raw is not None and raw.strip():
        return int(raw)
    if configured is None:
        return default
    return int(configured)


def _env_float(name: str, configured: Any, default: float) -> float:
    raw = os.getenv(name)
    if raw is not None and raw.strip():
        return float(raw)
    if configured is None:
        return default
    return float(configured)


def _env_bool(name: str, configured: Any, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is not None:
        value = raw
    elif configured is not None:
        value = configured
    else:
        return default
    if isinstance(value, bool):
        return value
    return str(value).strip().lower() not in {"0", "false", "no", "off"}
