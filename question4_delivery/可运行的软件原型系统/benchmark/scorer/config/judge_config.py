from __future__ import annotations

"""Helpers for loading the external LLM judge YAML configuration."""

from dataclasses import dataclass
import os
from pathlib import Path
from typing import Any


@dataclass(slots=True)
class JudgeConfig:
    """Runtime-ready judge config after YAML parsing and default filling."""

    enabled: bool
    provider: str
    model: str
    api_key_env: str
    api_key: str | None
    base_url: str | None
    timeout_seconds: int
    max_retries: int
    concurrency: int
    cache_dir: str
    resume_from_cache: bool
    include_reason: bool
    reason_max_chars: int
    extra_headers: dict[str, str]
    extra_body: dict[str, Any]

    def resolve_api_key(self) -> str:
        key = self.api_key or os.getenv(self.api_key_env)
        if not key:
            raise RuntimeError(
                f"Judge API key is missing. Set `{self.api_key_env}` or provide `api_key` in config."
            )
        return key


def _ensure_mapping(value: Any, field_name: str) -> dict[str, Any]:
    if value is None:
        return {}
    if not isinstance(value, dict):
        raise ValueError(f"Judge config field `{field_name}` must be a mapping object.")
    return value


def load_judge_config(config_path: Path) -> JudgeConfig:
    try:
        import yaml
    except ImportError as exc:
        raise RuntimeError(
            "Reading judge YAML config requires PyYAML. Install with `pip install pyyaml`."
        ) from exc

    with config_path.open("r", encoding="utf-8") as file:
        data = yaml.safe_load(file) or {}

    if not isinstance(data, dict):
        raise ValueError("Judge config must be a mapping object.")

    # The grouped sections are the preferred format, but we still accept
    # top-level fallbacks so older configs do not break immediately.
    auth = _ensure_mapping(data.get("auth"), "auth")
    endpoint = _ensure_mapping(data.get("endpoint"), "endpoint")
    request = _ensure_mapping(data.get("request"), "request")
    runtime = _ensure_mapping(data.get("runtime"), "runtime")
    output = _ensure_mapping(data.get("output"), "output")

    extra_headers = _ensure_mapping(
        request.get("extra_headers", data.get("extra_headers")),
        "request.extra_headers",
    )
    extra_body = _ensure_mapping(
        request.get("extra_body", data.get("extra_body")),
        "request.extra_body",
    )

    return JudgeConfig(
        enabled=bool(data.get("enabled", False)),
        provider=str(data.get("provider", "openai_compatible")),
        model=str(request.get("model", data.get("model", ""))),
        api_key_env=str(auth.get("api_key_env", data.get("api_key_env", "OPENAI_API_KEY"))),
        api_key=auth.get("api_key", data.get("api_key")),
        base_url=endpoint.get("base_url", data.get("base_url")),
        timeout_seconds=int(request.get("timeout_seconds", data.get("timeout_seconds", 60))),
        max_retries=int(request.get("max_retries", data.get("max_retries", 3))),
        concurrency=int(runtime.get("concurrency", data.get("concurrency", 1))),
        cache_dir=str(runtime.get("cache_dir", data.get("cache_dir", ".cache/judge"))),
        resume_from_cache=bool(
            runtime.get("resume_from_cache", data.get("resume_from_cache", True))
        ),
        include_reason=bool(output.get("include_reason", data.get("include_reason", True))),
        reason_max_chars=int(output.get("reason_max_chars", data.get("reason_max_chars", 20))),
        extra_headers={str(key): str(value) for key, value in extra_headers.items()},
        extra_body=dict(extra_body),
    )
