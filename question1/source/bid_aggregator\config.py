from __future__ import annotations

from pathlib import Path
import copy
import json
import os
from typing import Any

RECOMMENDED_MODELS = [
    "kimi-k2.6",
    "glm-5.1",
    "qwen3.6-plus",
    "qwen3.6-max-preview",
    "deepseek-v4-pro",
    "MiniMax/MiniMax-M2.7",
    "xfusion/DeepSeek-V4-Flash",
    "xfusion/GLM-5.1",
    "xfusion/MiniMax-M2.7",
]

API_KEY_PLACEHOLDERS = {
    "",
    "PASTE_IN_CONFIG_LOCAL_JSON_ONLY",
    "粘贴比赛提供的API Key",
    "<你的API Key>",
    "<API Key>",
    "YOUR_API_KEY",
    "your-api-key",
}


class LLMConfigError(RuntimeError):
    """Raised when LLM runtime configuration is enabled but unusable."""

DEFAULT_CONFIG = {
    "output_dir": "outputs",
    "database": "data/state.db",
    "max_results_per_source": 10,
    "request_timeout": 20,
    "polite_delay_seconds": 0.8,
    "llm": {
        "enabled": False,
        "base_url": "http://218.28.9.108:50053/v1",
        "model": "kimi-k2.6",
        "api_key_env": "HACKATHON_API_KEY",
        "api_key": "",
        "api_key_file": "",
        "timeout": 45,
        "stream": True,
        "max_tokens": 600,
        "max_records": 4,
        "json_mode": True,
        "intent_models": ["kimi-k2.6", "qwen3.6-plus", "deepseek-v4-pro"],
        "intent_timeout": 12,
        "intent_max_tokens": 900,
    },
    "login_cookies": {
        "jianyu360": "",
        "bidcenter": "",
        "chinabidding": "",
    },
}


def load_config(path: str | Path = "config.json") -> dict:
    config = copy.deepcopy(DEFAULT_CONFIG)
    path = Path(path)
    _merge_config_file(config, path)
    local_path = path.with_name(f"{path.stem}.local{path.suffix}")
    if local_path != path:
        _merge_config_file(config, local_path)
    if os.getenv("JIANYU_COOKIE"):
        config["login_cookies"]["jianyu360"] = os.getenv("JIANYU_COOKIE", "")
    if os.getenv("BIDCENTER_COOKIE"):
        config["login_cookies"]["bidcenter"] = os.getenv("BIDCENTER_COOKIE", "")
    if os.getenv("CHINABIDDING_COOKIE"):
        config["login_cookies"]["chinabidding"] = os.getenv("CHINABIDDING_COOKIE", "")
    if os.getenv("XFUSION_API_KEY") and not os.getenv(config["llm"].get("api_key_env", "")):
        config["llm"]["api_key_env"] = "XFUSION_API_KEY"
    api_key, source = resolve_llm_api_key(config)
    if api_key:
        config["llm"]["enabled"] = True
    config.setdefault("_secrets", {})["llm_api_key_source"] = source
    return config


def ensure_llm_runtime_ready(config: dict) -> None:
    llm_config = config.get("llm", {}) or {}
    if not bool(llm_config.get("enabled", False)):
        return
    api_key, _ = resolve_llm_api_key(config)
    if api_key:
        return
    raise LLMConfigError(
        "LLM 已启用但未配置 API Key。请在本机 config.local.json 的 llm.api_key 填写比赛 Key，"
        "或设置 HACKATHON_API_KEY/XFUSION_API_KEY。"
    )


def resolve_llm_api_key(config: dict) -> tuple[str, str]:
    llm_config = config.get("llm", {}) or {}
    inline_key = str(llm_config.get("api_key") or "").strip()
    if _looks_like_real_secret(inline_key):
        return inline_key, "config.llm.api_key"

    key_file = str(llm_config.get("api_key_file") or "").strip()
    if key_file:
        path = Path(key_file).expanduser()
        if path.exists():
            key = path.read_text(encoding="utf-8").strip()
            if _looks_like_real_secret(key):
                return key, f"{path.name}"

    key_env = str(llm_config.get("api_key_env", "HACKATHON_API_KEY") or "HACKATHON_API_KEY")
    env_key = os.getenv(key_env, "")
    if _looks_like_real_secret(env_key):
        return env_key, key_env
    if key_env != "XFUSION_API_KEY" and _looks_like_real_secret(os.getenv("XFUSION_API_KEY", "")):
        return os.getenv("XFUSION_API_KEY", ""), "XFUSION_API_KEY"
    return "", ""


def _looks_like_real_secret(value: str) -> bool:
    clean = str(value or "").strip()
    if not clean:
        return False
    if clean in API_KEY_PLACEHOLDERS:
        return False
    lowered = clean.lower()
    placeholder_tokens = ("paste", "placeholder", "your_", "your-", "example", "示例", "占位", "粘贴")
    return not any(token in lowered for token in placeholder_tokens)


def _merge_config_file(config: dict[str, Any], path: Path) -> None:
    if not path.exists():
        return
    loaded = json.loads(path.read_text(encoding="utf-8-sig"))
    for key, value in loaded.items():
        if key == "login_cookies":
            config["login_cookies"].update(value or {})
        elif key == "llm":
            config["llm"].update(value or {})
        else:
            config[key] = value
