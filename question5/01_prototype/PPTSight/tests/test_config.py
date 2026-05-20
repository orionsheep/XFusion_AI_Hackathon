from backend.app.config import Settings, load_env_file


def test_settings_has_storage_and_model_defaults():
    settings = Settings()

    assert settings.storage_dir.endswith("storage")
    assert settings.embedding_model
    assert settings.llm_model


def test_settings_defaults_to_hackathon_model_api_catalog():
    settings = Settings()

    assert settings.llm_base_url == "http://218.28.9.108:50053/v1"
    assert settings.llm_model == "xfusion/DeepSeek-V4-Flash"
    model_ids = {model["id"] for model in settings.available_llm_models}
    assert "kimi-k2.6" in model_ids
    assert "qwen3.6-max-preview" in model_ids
    assert "xfusion/DeepSeek-V4-Flash" in model_ids


def test_load_env_file_sets_missing_llm_secret(tmp_path, monkeypatch):
    monkeypatch.delenv("PPT_QA_LLM_API_KEY", raising=False)
    env_path = tmp_path / ".env"
    env_path.write_text("PPT_QA_LLM_API_KEY=local-secret\n", encoding="utf-8")

    load_env_file(env_path)

    assert Settings().llm_api_key == "local-secret"


def test_load_env_file_handles_windows_utf8_bom(tmp_path, monkeypatch):
    monkeypatch.delenv("PPT_QA_LLM_API_KEY", raising=False)
    env_path = tmp_path / ".env"
    env_path.write_text("\ufeffPPT_QA_LLM_API_KEY=local-secret\n", encoding="utf-8")

    load_env_file(env_path)

    assert Settings().llm_api_key == "local-secret"
