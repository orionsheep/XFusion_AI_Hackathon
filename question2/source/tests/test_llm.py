from __future__ import annotations

import json
import threading
import unittest
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from tests.helpers import SRC  # noqa: F401

from safefile_agent.llm import LLMConfig, OpenAICompatibleLLM, test_llm_connection


class LLMAdapterTests(unittest.TestCase):
    def test_chat_json_requests_json_mode_and_masks_smoke_status(self) -> None:
        with _running_llm_server() as fake:
            config = LLMConfig(base_url=fake.base_url, model="fake-model", api_key="secret-token", enabled=True)

            parsed = OpenAICompatibleLLM(config).chat_json(
                [{"role": "user", "content": 'Return {"ok":true}.'}],
                max_tokens=42,
            )
            smoke = test_llm_connection(config)

        self.assertEqual(parsed["ok"], True)
        self.assertEqual(fake.requests[0]["response_format"], {"type": "json_object"})
        self.assertEqual(fake.requests[0]["max_tokens"], 42)
        self.assertEqual(smoke["ok"], True)
        self.assertNotIn("secret-token", json.dumps(smoke, ensure_ascii=False))

    def test_chat_json_falls_back_when_provider_rejects_response_format(self) -> None:
        with _running_llm_server(reject_first_response_format=True) as fake:
            config = LLMConfig(base_url=fake.base_url, model="fake-model", api_key="secret-token", enabled=True)

            parsed = OpenAICompatibleLLM(config).chat_json([{"role": "user", "content": "Return JSON."}])

        self.assertEqual(parsed["ok"], True)
        self.assertEqual(len(fake.requests), 2)
        self.assertIn("response_format", fake.requests[0])
        self.assertNotIn("response_format", fake.requests[1])


class _running_llm_server:
    def __init__(self, reject_first_response_format: bool = False) -> None:
        self.reject_first_response_format = reject_first_response_format
        self.requests: list[dict] = []

    def __enter__(self) -> "_running_llm_server":
        handler = self._handler()
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        host, port = self.server.server_address
        self.base_url = f"http://{host}:{port}/v1"
        return self

    def __exit__(self, exc_type, exc, tb) -> None:
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)

    def _handler(self):
        owner = self

        class FakeLLMHandler(BaseHTTPRequestHandler):
            def do_POST(self) -> None:  # noqa: N802
                length = int(self.headers.get("Content-Length", "0"))
                payload = json.loads(self.rfile.read(length).decode("utf-8"))
                owner.requests.append(payload)
                if owner.reject_first_response_format and len(owner.requests) == 1:
                    self._send(
                        {"error": {"message": "response_format is unsupported by this provider"}},
                        HTTPStatus.BAD_REQUEST,
                    )
                    return
                self._send({"choices": [{"message": {"content": '```json\n{"ok":true,"label":"safefile-smoke"}\n```'}}]})

            def log_message(self, format: str, *args) -> None:
                return

            def _send(self, payload: dict, status: HTTPStatus = HTTPStatus.OK) -> None:
                body = json.dumps(payload).encode("utf-8")
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

        return FakeLLMHandler


if __name__ == "__main__":
    unittest.main()
