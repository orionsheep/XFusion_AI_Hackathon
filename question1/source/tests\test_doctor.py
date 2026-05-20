import json

from bid_aggregator.config import DEFAULT_CONFIG, load_config
from bid_aggregator.config import resolve_llm_api_key
from bid_aggregator.doctor import REQUIRED_DEPENDENCIES, run_doctor


def test_default_model_prefers_recommended_dashscope_model():
    assert DEFAULT_CONFIG["llm"]["model"] == "kimi-k2.6"


def test_requirements_include_httpx_for_fastapi_testclient():
    requirements = [line.strip() for line in open("requirements.txt", encoding="utf-8")]

    assert "httpx" in requirements


def test_doctor_reports_dependency_llm_cookie_and_sources_without_network(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("HACKATHON_API_KEY", raising=False)
    monkeypatch.delenv("XFUSION_API_KEY", raising=False)
    monkeypatch.delenv("JIANYU_COOKIE", raising=False)

    payload = run_doctor(smoke=False)

    assert payload["status"] in {"ok", "warning"}
    assert {item["package"] for item in payload["dependencies"]} >= set(REQUIRED_DEPENDENCIES)
    assert payload["llm"]["model"] == "kimi-k2.6"
    assert payload["llm"]["api_key_env"] == "HACKATHON_API_KEY"
    assert payload["llm"]["api_key_configured"] is False
    assert payload["cookies"]["jianyu360"]["configured"] is False
    assert payload["cookies"]["jianyu360"]["status"] == "missing"
    assert [source["source"] for source in payload["sources"][:3]] == [
        "中国招标投标公共服务平台",
        "中国采购与招标网",
        "剑鱼标讯（登录态）",
    ]
    assert payload["sources"][0]["recommended"] is True
    assert payload["sources"][3]["source"] == "采招网（登录态）"
    assert payload["sources"][3]["recommended"] is True
    assert payload["cookies"]["bidcenter"]["configured"] is False
    assert any("HACKATHON_API_KEY" in item for item in payload["recommendations"])


def test_doctor_reads_jianyu_cookie_from_environment(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("JIANYU_COOKIE", "SESSION=example")

    payload = run_doctor(smoke=False)

    assert payload["cookies"]["jianyu360"]["configured"] is True
    assert payload["cookies"]["jianyu360"]["status"] == "configured"


def test_doctor_reads_llm_key_from_local_config_file(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("HACKATHON_API_KEY", raising=False)
    (tmp_path / "config.json").write_text(
        json.dumps({"llm": {"enabled": True, "api_key": "local-test-key"}}, ensure_ascii=False),
        encoding="utf-8",
    )

    payload = run_doctor(smoke=False)

    assert payload["llm"]["enabled"] is True
    assert payload["llm"]["api_key_configured"] is True
    assert payload["llm"]["api_key_source"] == "config.llm.api_key"
    assert "local-test-key" not in json.dumps(payload, ensure_ascii=False)


def test_resolve_llm_api_key_ignores_public_placeholders(monkeypatch):
    monkeypatch.delenv("HACKATHON_API_KEY", raising=False)
    monkeypatch.delenv("XFUSION_API_KEY", raising=False)

    key, source = resolve_llm_api_key(
        {"llm": {"api_key": "PASTE_IN_CONFIG_LOCAL_JSON_ONLY", "api_key_env": "HACKATHON_API_KEY"}}
    )

    assert key == ""
    assert source == ""


def test_load_config_overlays_config_local_json(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    (tmp_path / "config.json").write_text(
        json.dumps({"llm": {"enabled": False, "model": "glm-5.1"}}, ensure_ascii=False),
        encoding="utf-8",
    )
    (tmp_path / "config.local.json").write_text(
        json.dumps({"llm": {"enabled": True, "api_key": "local-test-key"}}, ensure_ascii=False),
        encoding="utf-8",
    )

    config = load_config()

    assert config["llm"]["model"] == "glm-5.1"
    assert config["llm"]["enabled"] is True
    assert config["llm"]["api_key"] == "local-test-key"


def test_load_config_accepts_utf8_bom_local_config(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    (tmp_path / "config.local.json").write_text(
        "\ufeff" + json.dumps({"llm": {"enabled": True, "model": "xfusion/DeepSeek-V4-Flash"}}, ensure_ascii=False),
        encoding="utf-8",
    )

    config = load_config()

    assert config["llm"]["model"] == "xfusion/DeepSeek-V4-Flash"
    assert config["llm"]["enabled"] is True


def test_doctor_marks_endpoint_reachable_when_models_requires_auth(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    class Response:
        status_code = 401
        text = '{"error":{"message":"Invalid token"}}'

    def fake_get(url, **kwargs):
        assert url == "http://218.28.9.108:50053/v1/models"
        return Response()

    monkeypatch.setattr("bid_aggregator.doctor.requests.get", fake_get)

    payload = run_doctor(smoke=True)

    assert payload["llm"]["endpoint_reachable"] is True
    assert payload["llm"]["status"] == "reachable-auth-required"


def test_doctor_recommends_actions_for_partial_source_smoke_failures(monkeypatch):
    monkeypatch.setattr("bid_aggregator.doctor.load_config", lambda config_path="config.json": {})
    monkeypatch.setattr("bid_aggregator.doctor._check_dependencies", lambda: [{"package": "requests", "ok": True}])
    monkeypatch.setattr(
        "bid_aggregator.doctor._check_llm",
        lambda config, *, smoke, timeout: {
            "api_key_configured": True,
            "status": "ready",
            "model": "deepseek-v4-pro",
        },
    )
    monkeypatch.setattr(
        "bid_aggregator.doctor._check_cookies",
        lambda config: {
            "jianyu360": {"configured": True},
            "bidcenter": {"configured": True},
        },
    )
    monkeypatch.setattr(
        "bid_aggregator.doctor._check_sources",
        lambda config, *, smoke, timeout: [
            {
                "source": "中国招标投标公共服务平台",
                "kind": "public",
                "recommended": True,
                "smoke_checked": True,
                "smoke_status": "success",
            },
            {
                "source": "中国采购与招标网",
                "kind": "public",
                "recommended": True,
                "smoke_checked": True,
                "smoke_status": "failed",
                "http_status": 403,
                "message": "HTTP 状态码 403，抓取时会失败隔离。",
            },
            {
                "source": "剑鱼标讯（登录态）",
                "kind": "login",
                "recommended": True,
                "smoke_checked": True,
                "smoke_status": "success",
                "authenticated": True,
            },
            {
                "source": "采招网（登录态）",
                "kind": "login",
                "recommended": True,
                "smoke_checked": True,
                "smoke_status": "failed",
                "authenticated": True,
                "http_status": 403,
                "message": "HTTP 状态码 403，抓取时会失败隔离。",
            },
            {
                "source": "中国政府采购网",
                "kind": "public",
                "recommended": False,
                "smoke_checked": True,
                "smoke_status": "failed",
                "http_status": 403,
                "message": "HTTP 状态码 403，抓取时会失败隔离。",
            },
            {
                "source": "全国公共资源交易平台",
                "kind": "public",
                "recommended": False,
                "smoke_checked": True,
                "smoke_status": "failed",
                "message": "ProxyError: HTTPSConnectionPool(host='www.ggzy.gov.cn')",
            },
        ],
    )

    payload = run_doctor(source_smoke=True)

    joined = "\n".join(payload["recommendations"])
    assert payload["status"] == "warning"
    assert "真实来源体检仅有 2 个来源可直接访问" in joined
    assert "至少 3 个" in joined
    assert "中国采购与招标网、采招网（登录态）、中国政府采购网" in joined
    assert "403" in joined
    assert "全国公共资源交易平台" in joined
    assert "网络代理" in joined
    assert "采招网（登录态）" in joined
    assert "刷新 Cookie" in joined
