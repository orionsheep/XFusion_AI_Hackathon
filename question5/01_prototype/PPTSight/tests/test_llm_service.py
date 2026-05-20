from backend.app.services.llm import OpenAICompatibleClient


class FakeResponse:
    def __init__(self, payload=None, lines=None, error=None):
        self.payload = payload or {}
        self.lines = lines or []
        self.error = error

    def raise_for_status(self):
        if self.error:
            raise self.error
        return None

    def json(self):
        return self.payload

    def iter_lines(self):
        return iter(self.lines)


def test_openai_client_sends_chat_completion_request_with_bearer_token():
    captured = {}

    def fake_post(url, *, json, headers, timeout):
        captured.update({"url": url, "json": json, "headers": headers, "timeout": timeout})
        return FakeResponse({"choices": [{"message": {"content": " grounded answer "}}]})

    client = OpenAICompatibleClient(http_post=fake_post)

    answer = client.complete(
        base_url="http://example.test/v1",
        api_key="secret",
        model="xfusion/DeepSeek-V4-Flash",
        messages=[{"role": "user", "content": "Hello"}],
    )

    assert answer == "grounded answer"
    assert captured["url"] == "http://example.test/v1/chat/completions"
    assert captured["headers"]["Authorization"] == "Bearer secret"
    assert captured["json"]["model"] == "xfusion/DeepSeek-V4-Flash"
    assert captured["json"]["messages"] == [{"role": "user", "content": "Hello"}]
    assert captured["json"]["stream"] is False


def test_openai_client_parses_sse_streaming_chunks():
    def fake_post(url, *, json, headers, timeout):
        return FakeResponse(
            lines=[
                'data: {"choices":[{"delta":{"content":"证据"}}]}'.encode("utf-8"),
                'data: {"choices":[{"delta":{"content":"回答"}}]}'.encode("utf-8"),
                b"data: [DONE]",
            ]
        )

    client = OpenAICompatibleClient(http_post=fake_post)

    answer = client.complete(
        base_url="http://example.test/v1",
        api_key="secret",
        model="kimi-k2.6",
        messages=[{"role": "user", "content": "Hi"}],
        stream=True,
    )

    assert answer == "证据回答"


def test_default_openai_client_ignores_environment_proxy(monkeypatch):
    captured = {}

    def fake_httpx_post(url, **kwargs):
        captured.update({"url": url, **kwargs})
        return FakeResponse({"choices": [{"message": {"content": "ok"}}]})

    monkeypatch.setattr("backend.app.services.llm.httpx.post", fake_httpx_post)
    client = OpenAICompatibleClient()

    answer = client.complete(
        base_url="http://example.test/v1",
        api_key="secret",
        model="kimi-k2.6",
        messages=[{"role": "user", "content": "Hi"}],
    )

    assert answer == "ok"
    assert captured["trust_env"] is False


def test_openai_client_retries_transient_failures_before_success():
    attempts = []

    def flaky_post(url, *, json, headers, timeout):
        attempts.append(url)
        if len(attempts) < 3:
            raise RuntimeError("temporary gateway failure")
        return FakeResponse({"choices": [{"message": {"content": "stable answer"}}]})

    client = OpenAICompatibleClient(http_post=flaky_post, max_retries=2, retry_base_seconds=0)

    answer = client.complete(
        base_url="http://example.test/v1",
        api_key="secret",
        model="kimi-k2.6",
        messages=[{"role": "user", "content": "Hi"}],
    )

    assert answer == "stable answer"
    assert len(attempts) == 3


def test_openai_client_retries_http_status_failures_before_success():
    attempts = []

    def flaky_post(url, *, json, headers, timeout):
        attempts.append(url)
        if len(attempts) < 3:
            return FakeResponse(error=RuntimeError("429 Too Many Requests"))
        return FakeResponse({"choices": [{"message": {"content": "rate limited then stable"}}]})

    client = OpenAICompatibleClient(http_post=flaky_post, max_retries=2, retry_base_seconds=0)

    answer = client.complete(
        base_url="http://example.test/v1",
        api_key="secret",
        model="kimi-k2.6",
        messages=[{"role": "user", "content": "Hi"}],
    )

    assert answer == "rate limited then stable"
    assert len(attempts) == 3


def test_openai_client_allows_per_request_timeout_and_retry_budget():
    captured = {}
    attempts = []

    def flaky_post(url, *, json, headers, timeout):
        attempts.append(url)
        captured["timeout"] = timeout
        if len(attempts) == 1:
            raise RuntimeError("slow gateway")
        return FakeResponse({"choices": [{"message": {"content": "fast fallback budget"}}]})

    client = OpenAICompatibleClient(http_post=flaky_post, timeout_seconds=120, max_retries=4, retry_base_seconds=0)

    answer = client.complete(
        base_url="http://example.test/v1",
        api_key="secret",
        model="kimi-k2.6",
        messages=[{"role": "user", "content": "Hi"}],
        timeout_seconds=20,
        max_retries=1,
        retry_base_seconds=0,
    )

    assert answer == "fast fallback budget"
    assert captured["timeout"] == 20
    assert len(attempts) == 2
