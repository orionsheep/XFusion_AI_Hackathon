from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path


def load_env_file(path: str | Path) -> None:
    env_path = Path(path)
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip().lstrip("\ufeff")
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        if not key or key in os.environ:
            continue
        os.environ[key] = value.strip().strip('"').strip("'")


load_env_file(Path(__file__).resolve().parents[2] / ".env")


HACKATHON_LLM_BASE_URL = "http://218.28.9.108:50053/v1"

HACKATHON_LLM_MODELS = [
    {"id": "kimi-k2.6", "label": "kimi-k2.6", "family": "DashScope", "description": "综合性能最佳，吞吐量高，低延迟"},
    {"id": "glm-5.1", "label": "glm-5.1", "family": "DashScope", "description": "智谱 AI 模型，代码能力强"},
    {"id": "qwen3.6-plus", "label": "qwen3.6-plus", "family": "DashScope", "description": "通义千问快速版，响应快"},
    {"id": "qwen3.6-max-preview", "label": "qwen3.6-max-preview", "family": "DashScope", "description": "通义千问旗舰版，推理能力强，响应较慢"},
    {"id": "deepseek-v4-pro", "label": "deepseek-v4-pro", "family": "DashScope", "description": "DeepSeek 模型，中位响应最快"},
    {"id": "MiniMax/MiniMax-M2.7", "label": "MiniMax/MiniMax-M2.7", "family": "DashScope", "description": "MiniMax 模型，补充选项"},
    {"id": "xfusion/DeepSeek-V4-Flash", "label": "xfusion/DeepSeek-V4-Flash", "family": "XFusion local", "description": "超聚变本地部署备份模型"},
    {"id": "xfusion/GLM-5.1", "label": "xfusion/GLM-5.1", "family": "XFusion local", "description": "超聚变本地部署备份模型"},
    {"id": "xfusion/MiniMax-M2.7", "label": "xfusion/MiniMax-M2.7", "family": "XFusion local", "description": "超聚变本地部署备份模型"},
]


def _default_storage_dir() -> str:
    return str(Path(__file__).resolve().parents[2] / "storage")


@dataclass(frozen=True)
class Settings:
    storage_dir: str = field(default_factory=lambda: os.getenv("PPT_QA_STORAGE_DIR", _default_storage_dir()))
    database_path: str = field(
        default_factory=lambda: os.getenv(
            "PPT_QA_DATABASE_PATH",
            str(Path(os.getenv("PPT_QA_STORAGE_DIR", _default_storage_dir())) / "app.db"),
        )
    )
    embedding_model: str = field(default_factory=lambda: os.getenv("PPT_QA_EMBEDDING_MODEL", "BAAI/bge-m3"))
    llm_model: str = field(default_factory=lambda: os.getenv("PPT_QA_LLM_MODEL", "xfusion/DeepSeek-V4-Flash"))
    llm_base_url: str = field(default_factory=lambda: os.getenv("PPT_QA_LLM_BASE_URL", HACKATHON_LLM_BASE_URL))
    llm_api_key: str = field(default_factory=lambda: os.getenv("PPT_QA_LLM_API_KEY", ""))
    available_llm_models: list[dict[str, str]] = field(default_factory=lambda: [dict(model) for model in HACKATHON_LLM_MODELS])
    retrieval_top_k: int = field(default_factory=lambda: int(os.getenv("PPT_QA_RETRIEVAL_TOP_K", "8")))
    batch_concurrency: int = field(default_factory=lambda: int(os.getenv("PPT_QA_BATCH_CONCURRENCY", "8")))
    llm_timeout_seconds: float = field(default_factory=lambda: float(os.getenv("PPT_QA_LLM_TIMEOUT_SECONDS", "120")))
    llm_max_retries: int = field(default_factory=lambda: int(os.getenv("PPT_QA_LLM_MAX_RETRIES", "2")))
    llm_retry_base_seconds: float = field(default_factory=lambda: float(os.getenv("PPT_QA_LLM_RETRY_BASE_SECONDS", "0.5")))
    llm_max_in_flight: int = field(default_factory=lambda: int(os.getenv("PPT_QA_LLM_MAX_IN_FLIGHT", "8")))
    llm_top_k: int = field(default_factory=lambda: int(os.getenv("PPT_QA_LLM_TOP_K", "10")))
    llm_max_evidence_chars: int = field(default_factory=lambda: int(os.getenv("PPT_QA_LLM_MAX_EVIDENCE_CHARS", "700")))
