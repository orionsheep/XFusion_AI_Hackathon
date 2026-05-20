from pathlib import Path


def test_frontend_does_not_store_or_send_browser_llm_api_key():
    source = Path("frontend/src/App.jsx").read_text(encoding="utf-8")

    assert "llmApiKey" not in source
    assert "sessionStorage" not in source
    assert "Bearer Token" not in source
