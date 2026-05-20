from datetime import date

import bid_aggregator.intent_agent as intent_agent
from bid_aggregator.intent_agent import parse_intent_with_agent


TODAY = date(2026, 5, 19)


def test_llm_intent_parse_normalizes_runan_county(monkeypatch):
    calls = []

    class FakeClient:
        enabled = True

        def __init__(self, model):
            self.model = model

        def json_chat(self, messages, temperature=0.1):
            calls.append(self.model)
            return {
                "keyword": "服务器",
                "region": "汝南县",
                "province": "河南",
                "city": "驻马店",
                "district": "汝南县",
                "start_date": "2026-04-19",
                "end_date": "2026-05-19",
                "frequency": None,
                "send_time": None,
                "weekday": None,
                "month_day": None,
                "interval_minutes": None,
                "run_date": None,
                "confidence": 0.94,
                "steps": [
                    {"name": "Extractor", "status": "完成", "detail": "识别服务器主题"},
                    {"name": "GeoNormalizer", "status": "完成", "detail": "汝南县属于河南驻马店"},
                    {"name": "ScheduleParser", "status": "完成", "detail": "无定时语义"},
                    {"name": "Verifier", "status": "完成", "detail": "字段合法"},
                ],
                "warnings": [],
            }

    monkeypatch.setattr(intent_agent, "_build_intent_client", lambda config, model: FakeClient(model))

    result = parse_intent_with_agent(
        "最近1个月汝南县服务器招标信息都有哪些",
        {"llm": {"enabled": True, "api_key": "test-key"}},
        today=TODAY,
    )

    assert calls == ["kimi-k2.6"]
    assert result.parse_source == "llm"
    assert result.model == "kimi-k2.6"
    assert result.confidence == 0.94
    assert result.intent.keyword == "服务器"
    assert result.intent.region == "汝南县"
    assert result.intent.province == "河南"
    assert result.intent.city == "驻马店"
    assert result.intent.district == "汝南县"
    assert result.steps[1].name == "GeoNormalizer"


def test_intent_model_sequence_falls_back_to_qwen(monkeypatch):
    calls = []

    class FakeClient:
        enabled = True

        def __init__(self, model):
            self.model = model

        def json_chat(self, messages, temperature=0.1):
            calls.append(self.model)
            if self.model == "kimi-k2.6":
                raise RuntimeError("kimi unavailable")
            return {
                "keyword": "软件",
                "region": "驻马店",
                "province": "河南",
                "city": "驻马店",
                "district": None,
                "start_date": "2026-02-19",
                "end_date": "2026-05-19",
                "frequency": "daily",
                "send_time": "09:00",
                "weekday": None,
                "month_day": None,
                "interval_minutes": None,
                "run_date": None,
                "confidence": 0.88,
                "steps": [],
                "warnings": [],
            }

    monkeypatch.setattr(intent_agent, "_build_intent_client", lambda config, model: FakeClient(model))

    result = parse_intent_with_agent(
        "最近3个月驻马店市软件采购公告每天早上9点发给我",
        {"llm": {"enabled": True, "api_key": "test-key"}},
        today=TODAY,
    )

    assert calls == ["kimi-k2.6", "qwen3.6-plus"]
    assert result.parse_source == "llm"
    assert result.model == "qwen3.6-plus"
    assert result.intent.keyword == "软件"
    assert result.intent.frequency == "daily"
    assert result.intent.send_time == "09:00"


def test_gateway_failure_tries_next_model_before_rule_fallback(monkeypatch):
    calls = []

    class FakeClient:
        enabled = True

        def __init__(self, model):
            self.model = model

        def chat(self, messages, temperature=0.1, force_stream=None, allow_response_format=None):
            calls.append(self.model)
            if self.model == "kimi-k2.6":
                raise RuntimeError(
                    "HTTPError: 502 Server Error: Bad Gateway for url: "
                    "http://218.28.9.108:50053/v1/chat/completions"
                )
            return {
                "keyword": "服务器",
                "region": "汝南县",
                "province": "河南",
                "city": "驻马店",
                "district": "汝南县",
                "start_date": "2026-04-19",
                "end_date": "2026-05-19",
                "frequency": None,
                "send_time": None,
                "weekday": None,
                "month_day": None,
                "interval_minutes": None,
                "run_date": None,
                "confidence": 0.91,
                "steps": [],
                "warnings": [],
            }

    monkeypatch.setattr(intent_agent, "_build_intent_client", lambda config, model: FakeClient(model))

    result = parse_intent_with_agent(
        "最近1个月汝南县服务器招标信息都有哪些",
        {"llm": {"enabled": True, "api_key": "test-key"}},
        today=TODAY,
    )

    assert calls == ["kimi-k2.6", "qwen3.6-plus"]
    assert result.parse_source == "llm"
    assert result.model == "qwen3.6-plus"
    assert result.fallback_reason is None


def test_bad_model_json_falls_back_to_rule_result(monkeypatch):
    class FakeClient:
        enabled = True
        model = "kimi-k2.6"

        def json_chat(self, messages, temperature=0.1):
            raise ValueError("invalid json")

    monkeypatch.setattr(intent_agent, "_build_intent_client", lambda config, model: FakeClient())

    result = parse_intent_with_agent(
        "最近1个月汝南县服务器招标信息都有哪些",
        {"llm": {"enabled": True, "api_key": "test-key"}, "llm_intent_models": ["kimi-k2.6"]},
        today=TODAY,
    )

    assert result.parse_source == "rule"
    assert result.fallback_reason
    assert "invalid json" in result.fallback_reason
    assert result.intent.keyword == "服务器"
    assert result.intent.region == "汝南县"
    assert result.intent.province == "河南"
    assert result.intent.city == "驻马店"
    assert result.intent.district == "汝南县"


def test_prompt_echo_is_rejected_and_next_model_is_used(monkeypatch):
    calls = []

    class FakeClient:
        enabled = True

        def __init__(self, model):
            self.model = model

        def chat(self, messages, temperature=0.1, force_stream=None, allow_response_format=None):
            calls.append(self.model)
            if self.model == "kimi-k2.6":
                return {
                    "query": "最近1个月汝南县服务器招标信息都有哪些",
                    "rule_baseline": {"keyword": "服务器", "region": "汝南县"},
                    "output_schema": {"keyword": "string|null"},
                }
            return {
                "keyword": "服务器",
                "region": "汝南县",
                "province": "河南",
                "city": "驻马店",
                "district": "汝南县",
                "start_date": "2026-04-19",
                "end_date": "2026-05-19",
                "frequency": None,
                "send_time": None,
                "weekday": None,
                "month_day": None,
                "interval_minutes": None,
                "run_date": None,
                "confidence": 0.9,
                "steps": [],
                "warnings": [],
            }

    monkeypatch.setattr(intent_agent, "_build_intent_client", lambda config, model: FakeClient(model))

    result = parse_intent_with_agent(
        "最近1个月汝南县服务器招标信息都有哪些",
        {"llm": {"enabled": True, "api_key": "test-key"}},
        today=TODAY,
    )

    assert calls == ["kimi-k2.6", "qwen3.6-plus"]
    assert result.parse_source == "llm"
    assert result.model == "qwen3.6-plus"
    assert result.intent.province == "河南"


def test_landmark_region_is_recovered_when_model_says_unlimited(monkeypatch):
    class FakeClient:
        enabled = True

        def chat(self, messages, temperature=0.1, force_stream=None, allow_response_format=None):
            return {
                "keyword": "我哈巴雪山 户外",
                "region": "未限定",
                "province": None,
                "city": None,
                "district": None,
                "start_date": "2026-04-19",
                "end_date": "2026-05-19",
                "frequency": None,
                "send_time": None,
                "weekday": None,
                "month_day": None,
                "interval_minutes": None,
                "run_date": None,
                "confidence": 0.75,
                "steps": [],
                "warnings": [],
            }

    monkeypatch.setattr(intent_agent, "_build_intent_client", lambda config, model: FakeClient())

    result = parse_intent_with_agent(
        "我想在哈巴雪山那一片看一看有没有什么好东西，想投一些户外的",
        {"llm": {"enabled": True, "api_key": "test-key"}, "llm_intent_models": ["kimi-k2.6"]},
        today=TODAY,
    )

    assert result.parse_source == "llm"
    assert result.intent.keyword == "户外"
    assert result.intent.region == "哈巴雪山"
    assert result.intent.province == "云南省"
    assert result.intent.city == "迪庆藏族自治州"
    assert result.intent.district == "香格里拉市"


def test_all_gateway_failures_return_sanitized_rule_fallback(monkeypatch):
    calls = []

    class FakeClient:
        enabled = True

        def __init__(self, model):
            self.model = model

        def chat(self, messages, temperature=0.1, force_stream=None, allow_response_format=None):
            calls.append(self.model)
            raise RuntimeError(
                "HTTPError: 502 Server Error: Bad Gateway for url: "
                "http://218.28.9.108:50053/v1/chat/completions"
            )

        def json_chat(self, messages, temperature=0.1):
            raise AssertionError("intent parsing should use a single chat call for real clients")

    monkeypatch.setattr(intent_agent, "_build_intent_client", lambda config, model: FakeClient(model))

    result = parse_intent_with_agent(
        "最近1个月汝南县服务器招标信息都有哪些",
        {"llm": {"enabled": True, "api_key": "test-key"}},
        today=TODAY,
    )

    assert calls == ["kimi-k2.6", "qwen3.6-plus", "deepseek-v4-pro"]
    assert result.parse_source == "rule"
    assert result.fallback_reason
    assert "kimi-k2.6: 模型网关暂不可用（HTTP 502）" in result.fallback_reason
    assert "qwen3.6-plus: 模型网关暂不可用（HTTP 502）" in result.fallback_reason
    assert "deepseek-v4-pro: 模型网关暂不可用（HTTP 502）" in result.fallback_reason
    assert result.fallback_reason.endswith("已使用规则解析。")
    assert "chat/completions" not in result.fallback_reason
    assert "218.28.9.108" not in result.fallback_reason


def test_intent_prompt_schema_does_not_inject_runan_example_values():
    query = "我想在哈巴雪山那一片看一看有没有什么好东西，想投一些户外的"
    rule_intent = intent_agent.parse_query(query, today=TODAY)
    messages = intent_agent._intent_messages(query, TODAY, rule_intent, {"available": False})
    prompt = "\n".join(message["content"] for message in messages)

    assert "汝南县" not in prompt
    assert "驻马店" not in prompt
    assert "服务器" not in prompt
    assert "哈巴雪山" in prompt


def test_missing_api_key_uses_rule_without_model_call(monkeypatch):
    def fail_if_called(config, model):
        raise AssertionError("model should not be called without an API key")

    monkeypatch.setattr(intent_agent, "_build_intent_client", fail_if_called)

    result = parse_intent_with_agent(
        "2026年4月份北京充电桩相关的招标信息都有哪些",
        {"llm": {"enabled": False, "api_key": ""}},
        today=TODAY,
    )

    assert result.parse_source == "rule"
    assert result.model == ""
    assert result.fallback_reason == "模型未启用或未配置 API Key，使用规则解析。"
    assert result.intent.keyword == "充电桩"
    assert result.intent.region == "北京"
