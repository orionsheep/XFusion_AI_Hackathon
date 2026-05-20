from datetime import date

from bid_aggregator.agent import run_agent_enrichment
from bid_aggregator.llm import HackathonLLMClient, _extract_json
from bid_aggregator.models import TenderRecord
from bid_aggregator.nlp import parse_query


def test_agent_enrichment_skips_when_llm_disabled():
    intent = parse_query("最近1个月安徽省服务器招标信息都有哪些", today=date(2026, 5, 17))
    record = TenderRecord(
        title="安徽服务器采购项目招标公告",
        publish_date="2026-05-01",
        source="中国政府采购网",
        url="https://example.com/server",
        summary="采购服务器。",
    )

    trace = run_agent_enrichment(intent, [record], {"llm": {"enabled": False}})

    assert trace.enabled is False
    assert trace.steps[0].status == "跳过"
    assert record.llm_summary == ""


def test_agent_enrichment_runs_five_model_backed_agents(monkeypatch):
    intent = parse_query("最近1个月安徽省服务器招标信息都有哪些", today=date(2026, 5, 17))
    record = TenderRecord(
        title="安徽服务器采购项目招标公告",
        publish_date="2026-05-01",
        source="中国政府采购网",
        url="https://example.com/server",
        summary="本项目采购服务器及配套服务，投标截止时间为2026-05-20。",
        deadline="2026-05-20",
    )
    calls = []

    class FakeClient:
        enabled = True
        model = "deepseek-v4-pro"

        def json_chat(self, messages):
            system = messages[0]["content"]
            calls.append(system)
            if "字段抽取 Agent" in system:
                return {
                    "global_insight": "字段抽取完成。",
                    "records": [
                        {
                            "index": 1,
                            "core_summary": "采购服务器及配套服务。",
                            "risk_insight": "截止时间为2026-05-20。",
                            "action_suggestion": "下载附件复核参数。",
                            "deadline": "2026-05-20",
                            "relevance": "high",
                        }
                    ],
                }
            if "质量复核 Agent" in system:
                return {"global_insight": "字段完整且来源可追溯。", "records": []}
            if "Word 成稿 Agent" in system:
                return {"global_insight": "报告重点关注服务器采购截止时间。", "records": []}
            return {"global_insight": "ok", "records": []}

    monkeypatch.setattr(HackathonLLMClient, "from_config", classmethod(lambda cls, config: FakeClient()))

    trace = run_agent_enrichment(intent, [record], {"llm": {"enabled": True, "max_records": 4}})

    assert len(calls) == 5
    assert [step.name for step in trace.steps] == [
        "意图解析 Agent",
        "多源检索 Agent",
        "字段抽取 Agent",
        "质量复核 Agent",
        "Word 成稿 Agent",
    ]
    assert record.llm_summary == "采购服务器及配套服务。"
    assert record.llm_risk == "截止时间为2026-05-20。"
    assert record.action_suggestion == "下载附件复核参数。"
    assert trace.summary == "报告重点关注服务器采购截止时间。"


def test_agent_enrichment_reviews_raw_candidates_when_final_records_empty(monkeypatch):
    intent = parse_query("最近1个月河南服务器招标信息都有哪些", today=date(2026, 5, 18))
    candidate = TenderRecord(
        title="医院综合楼改造项目招标公告",
        publish_date="2026-05-10",
        source="中国采购与招标网",
        url="https://example.com/bid",
        summary="来源站返回的候选公告。",
    )
    captured = {}

    class FakeClient:
        enabled = True
        model = "deepseek-v4-pro"

        def json_chat(self, messages):
            captured["messages"] = messages
            return {
                "global_insight": "已审阅来源候选。",
                "records": [
                    {
                        "index": 1,
                        "core_summary": "候选公告需复核。",
                        "risk_insight": "未识别截止时间。",
                        "action_suggestion": "打开链接确认地区。",
                    }
                ],
            }

    monkeypatch.setattr(HackathonLLMClient, "from_config", classmethod(lambda cls, config: FakeClient()))

    trace = run_agent_enrichment(intent, [], {"llm": {"enabled": True}}, candidate_records=[candidate])

    assert trace.enabled is True
    assert trace.model == "deepseek-v4-pro"
    assert any(step.name == "候选审阅" and step.status == "完成" for step in trace.steps)
    assert "未调用模型" not in " ".join(step.detail for step in trace.steps)
    assert candidate.llm_summary == "候选公告需复核。"
    assert "公告证据" in captured["messages"][1]["content"]


def test_agent_enrichment_calls_model_for_empty_result_diagnostic(monkeypatch):
    intent = parse_query("最近1个月河南招标信息都有哪些", today=date(2026, 5, 18))
    captured = {}

    class FakeClient:
        enabled = True
        model = "deepseek-v4-pro"

        def json_chat(self, messages):
            captured["messages"] = messages
            return {"global_insight": "建议放宽关键词或检查来源登录态。", "records": []}

    monkeypatch.setattr(HackathonLLMClient, "from_config", classmethod(lambda cls, config: FakeClient()))

    trace = run_agent_enrichment(intent, [], {"llm": {"enabled": True}}, candidate_records=[])

    assert trace.enabled is True
    assert trace.summary == "建议放宽关键词或检查来源登录态。"
    assert any(step.name == "空结果诊断" and step.status == "完成" for step in trace.steps)
    assert "未调用模型" not in " ".join(step.detail for step in trace.steps)
    assert "空结果诊断" in captured["messages"][1]["content"]


def test_agent_enrichment_reviews_at_least_four_records_even_if_local_config_is_lower(monkeypatch):
    intent = parse_query("最近1个月河南招标信息都有哪些", today=date(2026, 5, 18))
    records = [
        TenderRecord(
            title=f"河南项目{i}招标公告",
            publish_date="2026-05-10",
            source="中国采购与招标网",
            url=f"https://example.com/{i}",
            summary="招标公告。",
        )
        for i in range(5)
    ]
    captured = {}

    class FakeClient:
        enabled = True
        model = "deepseek-v4-pro"

        def json_chat(self, messages):
            captured["prompt"] = messages[1]["content"]
            return {"global_insight": "ok", "records": []}

    monkeypatch.setattr(HackathonLLMClient, "from_config", classmethod(lambda cls, config: FakeClient()))

    run_agent_enrichment(intent, records, {"llm": {"enabled": True, "max_records": 1}})

    assert captured["prompt"].count('"index":') >= 5


def test_llm_client_extracts_json_from_fenced_response(monkeypatch):
    client = HackathonLLMClient(
        base_url="http://218.28.9.108:50053/v1",
        api_key="test-key",
        model="kimi-k2.6",
        enabled=True,
    )
    monkeypatch.setattr(client, "chat", lambda messages, temperature=0.1: '```json\n{"global_insight":"ok"}\n```')

    payload = client.json_chat([{"role": "user", "content": "hi"}])

    assert payload == {"global_insight": "ok"}


def test_llm_client_streams_chat_chunks(monkeypatch):
    captured = {}

    class FakeResponse:
        def raise_for_status(self):
            return None

        def iter_lines(self, decode_unicode=False):
            assert decode_unicode is False
            yield b'data: {"choices":[]}'
            yield 'data: {"choices":[{"delta":{"content":"{\\"global_insight\\":"}}]}'.encode()
            yield 'data: {"choices":[{"delta":{"content":"\\"中文\\"}"}}]}'.encode()
            yield b"data: [DONE]"

    def fake_post(url, headers, json, timeout, stream):
        captured.update({"json": json, "timeout": timeout, "stream": stream})
        return FakeResponse()

    monkeypatch.setattr("bid_aggregator.llm.requests.post", fake_post)
    client = HackathonLLMClient(
        base_url="http://example.test/v1",
        api_key="test-key",
        model="fast-model",
        timeout=30,
        enabled=True,
        stream=True,
        max_tokens=320,
        json_mode=True,
    )

    text = client.chat([{"role": "user", "content": "return json"}])

    assert text == '{"global_insight":"中文"}'
    assert captured["stream"] is True
    assert captured["json"]["stream"] is True
    assert captured["json"]["max_tokens"] == 320
    assert captured["json"]["response_format"] == {"type": "json_object"}


def test_llm_client_can_use_non_stream_response(monkeypatch):
    captured = {}

    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {"choices": [{"message": {"content": "plain"}}]}

    def fake_post(url, headers, json, timeout, stream):
        captured.update({"json": json, "stream": stream})
        return FakeResponse()

    monkeypatch.setattr("bid_aggregator.llm.requests.post", fake_post)
    client = HackathonLLMClient(
        base_url="http://example.test/v1",
        api_key="test-key",
        model="fast-model",
        enabled=True,
        stream=False,
        max_tokens=256,
        json_mode=False,
    )

    assert client.chat([{"role": "user", "content": "hi"}]) == "plain"
    assert captured["stream"] is False
    assert captured["json"]["stream"] is False
    assert captured["json"]["max_tokens"] == 256
    assert "response_format" not in captured["json"]


def test_extract_json_salvages_common_model_punctuation_errors():
    text = """
    {
      "global_insight": "needs attention",
      "records": [
        {
          "index": 1
          "core_summary": "server project",
          "risk_insight": "deadline unknown",
          "action_suggestion": "check attachment"
        }
      ]
    }
    """

    payload = _extract_json(text)

    assert payload["global_insight"] == "needs attention"
    assert payload["records"][0]["index"] == 1
    assert payload["records"][0]["core_summary"] == "server project"
    assert payload["records"][0]["risk_insight"] == "deadline unknown"
    assert payload["records"][0]["action_suggestion"] == "check attachment"
