from __future__ import annotations

import json
import os
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

from tests.helpers import SRC  # noqa: F401
from tests.test_llm import _running_llm_server

from safefile_agent.models import DirectoryAnalysis
from safefile_agent.webapp import _handle_plan, create_server


class WebAppTests(unittest.TestCase):
    def test_homepage_contains_chat_interface_and_controls(self) -> None:
        with _running_server() as base_url:
            response = _get(f"{base_url}/")

        self.assertIn("SafeFile Agent", response)
        self.assertIn('data-testid="chat-feed"', response)
        self.assertIn('data-testid="root-path"', response)
        self.assertIn('data-testid="plan-table"', response)
        self.assertIn('data-testid="plan-groups"', response)
        self.assertIn('data-testid="risk-safe-group"', response)
        self.assertIn('data-testid="risk-review-group"', response)
        self.assertNotIn("LLM 适配层", response)
        self.assertNotIn("Ship" + "Any", response)
        self.assertNotIn("/assets/" + "shipany", response)
        self.assertNotIn("heart-wave", response)
        self.assertIn("/assets/safefile-logo.svg", response)
        self.assertIn('data-page="workbench"', response)
        self.assertIn('class="page-view active"', response)
        self.assertIn('class="workflow-actions hidden"', response)
        self.assertIn('id="operationProgress"', response)
        self.assertIn('class="progress-bar"', response)
        self.assertIn("withLoading", response)
        self.assertIn('id="llmApiKey"', response)
        self.assertIn('id="testLlmBtn"', response)
        self.assertIn('id="ocrToggle"', response)
        self.assertIn('id="languageToggle"', response)
        self.assertIn("LLM 意图对话", response)
        self.assertIn("xfusion/DeepSeek-V4-Flash", response)
        self.assertIn('data-testid="site-nav"', response)
        self.assertIn('data-testid="history-panel"', response)
        self.assertIn('data-testid="settings-panel"', response)
        self.assertIn('data-testid="help-panel"', response)
        self.assertIn('data-ui-style="encrypted-workspace"', response)
        self.assertIn('class="encrypted-shell"', response)
        self.assertIn('class="app-rail"', response)
        self.assertIn("vault-panel", response)
        self.assertIn("workspace-stage", response)
        self.assertIn('class="workspace-title"', response)
        self.assertIn("WORKSPACE", response)
        self.assertIn('class="workspace-search"', response)
        self.assertIn('id="uploadAction"', response)
        self.assertIn('class="pinned-card"', response)
        self.assertIn('class="security-card"', response)
        self.assertIn('class="file-grid"', response)
        self.assertIn('data-testid="source-library"', response)
        self.assertIn('data-testid="chat-column"', response)
        self.assertIn('data-testid="results-column"', response)
        self.assertIn('id="sourceDropZone"', response)
        self.assertIn('id="sourceUploadBtn"', response)
        self.assertIn('id="sourceFileInput"', response)
        self.assertIn('id="sourceList"', response)
        self.assertIn('class="source-remove"', response)
        self.assertIn("removeSourceItem", response)
        self.assertIn('class="column-resizer"', response)
        self.assertIn("素材库", response)
        self.assertIn("拖拽文件夹、PDF、PPT 或 PPTX", response)
        self.assertIn("选择文件", response)
        self.assertNotIn('content:"OK"', response)
        self.assertNotIn('id="intentFileName"', response)
        self.assertIn("整理计划", response)
        self.assertIn("执行历史", response)
        self.assertIn("initResizableColumns", response)
        self.assertIn('id="chatResizeHandle"', response)
        self.assertIn('class="chat-row-resizer"', response)
        self.assertIn("initResizableChat", response)
        self.assertIn('id="planDetailDialog"', response)
        self.assertIn("openPlanDetail", response)
        self.assertIn("安全建议：0 项", response)
        self.assertIn("需要复核：0 项", response)

    def test_static_safefile_logo_asset_is_served(self) -> None:
        with _running_server() as base_url:
            body, content_type = _get_bytes(f"{base_url}/assets/safefile-logo.svg")

        self.assertGreater(len(body), 500)
        self.assertIn("image/svg+xml", content_type)
        self.assertNotIn(b"linearGradient", body)
        self.assertIn(b"SAFEFILE_MARK", body)

    def test_api_analyze_plan_apply_and_undo_flow(self) -> None:
        with tempfile.TemporaryDirectory() as tmp, _running_server() as base_url:
            root = Path(tmp) / "messy"
            root.mkdir()
            (root / "invoice.txt").write_text("invoice from supplier", encoding="utf-8")

            analysis = _post_json(f"{base_url}/api/analyze", {"root": str(root)})
            self.assertEqual(analysis["ok"], True)
            self.assertEqual(analysis["analysis"]["summary"]["total_files"], 1)

            planned = _post_json(f"{base_url}/api/plan", {"root": str(root)})
            self.assertEqual(planned["ok"], True)
            self.assertEqual(planned["plan"]["moves"][0]["target_dir"], "文档/财务")

            preview = _post_json(f"{base_url}/api/apply", {"root": str(root), "plan": planned["plan"], "confirm": False})
            self.assertEqual(preview["result"]["executed"], False)
            self.assertTrue((root / "invoice.txt").exists())

            applied = _post_json(f"{base_url}/api/apply", {"root": str(root), "plan": planned["plan"], "confirm": True})
            self.assertTrue(applied["result"]["run_id"])
            self.assertEqual(applied["folders"][0]["relative_dir"], "文档/财务")
            self.assertEqual(applied["folders"][0]["operation_count"], 1)
            self.assertIn(str(root / "文档" / "财务"), applied["reply"])
            self.assertTrue((root / "文档" / "财务" / "invoice.txt").exists())

            undone = _post_json(f"{base_url}/api/undo", {"root": str(root), "run_id": applied["result"]["run_id"]})
            self.assertEqual(undone["ok"], True)
            self.assertTrue((root / "invoice.txt").exists())

            history = _post_json(f"{base_url}/api/history", {"root": str(root)})
            self.assertEqual(history["ok"], True)
            self.assertEqual(history["runs"][0]["run_id"], applied["result"]["run_id"])
            self.assertIn("moved", history["runs"][0]["statuses"])
            self.assertEqual(history["runs"][0]["folders"][0]["relative_dir"], "文档/财务")
            self.assertIn("invoice.txt", history["runs"][0]["folders"][0]["files"])
            self.assertTrue(history["runs"][0]["report_html"].endswith(".html"))
            self.assertTrue(Path(history["runs"][0]["report_html"]).exists())

    def test_api_chat_understands_scan_and_plan_intents(self) -> None:
        with tempfile.TemporaryDirectory() as tmp, _running_server() as base_url:
            root = Path(tmp) / "messy"
            root.mkdir()
            (root / "course_notes.md").write_text("Python course lecture notes.", encoding="utf-8")

            response = _post_json(f"{base_url}/api/chat", {"root": str(root), "message": "请扫描这个目录并生成整理方案"})

            self.assertEqual(response["ok"], True)
            self.assertIn("analysis", response)
            self.assertIn("plan", response)
            self.assertIn("文档/学习", response["reply"])

    def test_api_chat_filters_plan_by_requested_extension(self) -> None:
        with tempfile.TemporaryDirectory() as tmp, _running_server() as base_url:
            root = Path(tmp) / "messy"
            root.mkdir()
            (root / "plain.docx").write_bytes(b"PK\x03\x04document")
            (root / "invoice.txt").write_text("invoice from supplier", encoding="utf-8")

            response = _post_json(
                f"{base_url}/api/chat",
                {
                    "root": str(root),
                    "message": "请只整理后缀为 DOCX 的文件",
                },
            )

            self.assertEqual(response["ok"], True)
            self.assertEqual([move["source"] for move in response["plan"]["moves"]], ["plain.docx"])
            self.assertEqual(response["plan"]["moves"][0]["target_dir"], "文档/通用")
            self.assertIn("plain.docx", response["reply"])

    def test_api_chat_understands_english_only_docx_request(self) -> None:
        with tempfile.TemporaryDirectory() as tmp, _running_server() as base_url:
            root = Path(tmp) / "messy"
            root.mkdir()
            (root / "plain.docx").write_bytes(b"PK\x03\x04document")
            (root / "invoice.txt").write_text("invoice from supplier", encoding="utf-8")

            response = _post_json(
                f"{base_url}/api/chat",
                {
                    "root": str(root),
                    "message": "only DOCX files",
                },
            )

            self.assertEqual(response["ok"], True)
            self.assertEqual([move["source"] for move in response["plan"]["moves"]], ["plain.docx"])

    def test_api_chat_answers_docx_count_without_generating_plan(self) -> None:
        with tempfile.TemporaryDirectory() as tmp, _running_server() as base_url:
            root = Path(tmp) / "messy"
            root.mkdir()
            (root / "brief.docx").write_bytes(b"PK\x03\x04brief")
            (root / "notes.docx").write_bytes(b"PK\x03\x04notes")
            (root / "invoice.txt").write_text("invoice from supplier", encoding="utf-8")

            response = _post_json(
                f"{base_url}/api/chat",
                {
                    "root": str(root),
                    "message": "帮我看看有多少docx文档",
                },
            )

            self.assertEqual(response["ok"], True)
            self.assertIn("analysis", response)
            self.assertNotIn("plan", response)
            self.assertIn("找到 2 个 DOCX 文件", response["reply"])
            self.assertIn("brief.docx", response["reply"])
            self.assertIn("notes.docx", response["reply"])

            folder_word_response = _post_json(
                f"{base_url}/api/chat",
                {
                    "root": str(root),
                    "message": "帮我看看这个文件夹里有多少docx文档",
                },
            )

            self.assertEqual(folder_word_response["ok"], True)
            self.assertNotIn("plan", folder_word_response)
            self.assertIn("找到 2 个 DOCX 文件", folder_word_response["reply"])

    def test_api_chat_uses_llm_to_classify_natural_lookup_intent(self) -> None:
        with tempfile.TemporaryDirectory() as tmp, _running_chat_intent_llm(
            {"intent": "lookup", "extensions": [".docx"], "requires_scan": True}
        ) as fake:
            root = Path(tmp) / "messy"
            root.mkdir()
            config_path = Path(tmp) / "llm_config.json"
            config_path.write_text(
                json.dumps(
                    {
                        "enabled": True,
                        "base_url": fake.base_url,
                        "model": "fake-intent-model",
                        "api_key": "secret-token",
                    }
                ),
                encoding="utf-8",
            )
            (root / "brief.docx").write_bytes(b"PK\x03\x04brief")
            (root / "notes.docx").write_bytes(b"PK\x03\x04notes")
            (root / "invoice.txt").write_text("invoice from supplier", encoding="utf-8")

            with _running_server(llm_config_path=config_path) as base_url:
                response = _post_json(
                    f"{base_url}/api/chat",
                    {
                        "root": str(root),
                        "message": "帮我看看有几份 Word 文档",
                    },
                )

            self.assertGreaterEqual(len(fake.requests), 1)
            self.assertEqual(response["ok"], True)
            self.assertIn("analysis", response)
            self.assertNotIn("plan", response)
            self.assertIn("找到 2 个 DOCX 文件", response["reply"])
            self.assertIn("brief.docx", response["reply"])
            self.assertIn("notes.docx", response["reply"])

    def test_api_chat_creates_target_folder_for_related_content(self) -> None:
        with tempfile.TemporaryDirectory() as tmp, _running_server() as base_url:
            root = Path(tmp) / "messy"
            root.mkdir()
            (root / "ai_notes.txt").write_text("人工智能模型训练 推理 部署", encoding="utf-8")
            (root / "travel.txt").write_text("周末旅行清单", encoding="utf-8")

            response = _post_json(
                f"{base_url}/api/chat",
                {
                    "root": str(root),
                    "message": "新建一个文件夹叫 AI资料，存放有关人工智能模型的内容",
                },
            )

            self.assertEqual(response["ok"], True)
            self.assertEqual([move["source"] for move in response["plan"]["moves"]], ["ai_notes.txt"])
            self.assertEqual(response["plan"]["moves"][0]["target_dir"], "文档/AI资料")
            self.assertIn("AI资料", response["reply"])

    def test_language_toggle_covers_primary_visible_controls(self) -> None:
        with _running_server() as base_url:
            response = _get(f"{base_url}/")

        self.assertIn('data-i18n="sourceTitle"', response)
        self.assertIn('data-i18n="rootLabel"', response)
        self.assertIn('data-i18n="sendButton"', response)
        self.assertIn('data-i18n="scanButton"', response)
        self.assertIn('data-i18n="planButton"', response)
        self.assertIn('data-i18n="resultTitle"', response)
        self.assertIn('data-i18n="dryRunButton"', response)
        self.assertIn('data-i18n="settingsTitle"', response)
        self.assertIn('"Source Library"', response)
        self.assertIn('"Send"', response)
        self.assertIn('"Safe Preview"', response)

    def test_api_plan_forwards_ocr_flag_to_scanner(self) -> None:
        with tempfile.TemporaryDirectory() as tmp, patch("safefile_agent.webapp.scan_directory") as scan_directory:
            root = Path(tmp) / "messy"
            root.mkdir()
            scan_directory.return_value = DirectoryAnalysis(root=root, files=[], summary={"total_files": 0})

            response = _handle_plan({"root": str(root), "ocr": True})

        self.assertEqual(response["ok"], True)
        scan_directory.assert_called_once_with(root.resolve(), max_files=1000, enable_ocr=True)

    def test_api_deep_scan_reports_background_progress(self) -> None:
        with tempfile.TemporaryDirectory() as tmp, _running_server() as base_url:
            root = Path(tmp) / "messy"
            root.mkdir()
            for index in range(6):
                (root / f"photo_{index}.jpg").write_bytes(b"jpg")

            started = _post_json(f"{base_url}/api/deep-scan/start", {"root": str(root), "max_files": 20})

            self.assertEqual(started["ok"], True)
            self.assertTrue(started["job_id"])

            status = {}
            for _ in range(20):
                status = _post_json(f"{base_url}/api/deep-scan/status", {"job_id": started["job_id"]})
                if status["job"]["status"] == "complete":
                    break

            self.assertEqual(status["job"]["status"], "complete")
            self.assertEqual(status["job"]["analysis"]["summary"]["total_files"], 6)
            self.assertGreaterEqual(status["job"]["scanned_files"], 6)

    def test_api_llm_config_saves_competition_defaults_without_leaking_key(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            config_path = Path(tmp) / "server" / "llm_config.json"
            ignored_client_path = Path(tmp) / "client-controlled.json"
            with _running_server(llm_config_path=config_path) as base_url:
                saved = _post_json(
                    f"{base_url}/api/llm/config",
                    {
                        "config_path": str(ignored_client_path),
                        "api_key": "secret-token",
                        "model": "xfusion/DeepSeek-V4-Flash",
                    },
                )
                status = _post_json(f"{base_url}/api/llm/status", {"config_path": str(ignored_client_path)})

            self.assertEqual(saved["ok"], True)
            self.assertTrue(config_path.exists())
            self.assertFalse(ignored_client_path.exists())
            self.assertTrue(saved["status"]["enabled"])
            self.assertIn("218.28.9.108:50053/v1", saved["status"]["base_url"])
            self.assertNotIn("secret-token", json.dumps(saved, ensure_ascii=False))
            self.assertEqual(status["status"]["model"], "xfusion/DeepSeek-V4-Flash")
            self.assertEqual(status["status"]["api_key"], "已配置")

    def test_api_llm_test_checks_connectivity_without_leaking_key(self) -> None:
        with _running_llm_server() as fake_llm, _running_server() as base_url:
            response = _post_json(
                f"{base_url}/api/llm/test",
                {
                    "base_url": fake_llm.base_url,
                    "api_key": "secret-token",
                    "model": "fake-model",
                },
            )

            self.assertEqual(response["ok"], True)
            self.assertEqual(response["test"]["result"]["label"], "safefile-smoke")
            self.assertNotIn("secret-token", json.dumps(response, ensure_ascii=False))

    def test_non_loopback_server_requires_auth_token_and_checks_post_headers(self) -> None:
        with self.assertRaises(ValueError):
            create_server("0.0.0.0", 0)

        with _running_server(host="0.0.0.0", connect_host="127.0.0.1", auth_token="token") as base_url:
            with self.assertRaises(urllib.error.HTTPError) as raised:
                _post_json(f"{base_url}/api/llm/status", {})
            self.assertEqual(raised.exception.code, 401)

            authorized = _post_json(f"{base_url}/api/llm/status", {}, headers={"X-SafeFile-Token": "token"})

        self.assertEqual(authorized["ok"], True)

    def test_api_errors_are_json(self) -> None:
        with _running_server() as base_url:
            with self.assertRaises(urllib.error.HTTPError) as raised:
                _post_json(f"{base_url}/api/analyze", {"root": "Z:/path/that/does/not/exist"})

        error = json.loads(raised.exception.read().decode("utf-8"))
        self.assertEqual(error["ok"], False)
        self.assertIn("does not exist", error["error"].lower())


class _running_server:
    def __init__(
        self,
        host: str = "127.0.0.1",
        connect_host: str | None = None,
        auth_token: str | None = None,
        llm_config_path: Path | None = None,
    ) -> None:
        self.host = host
        self.connect_host = connect_host
        self.auth_token = auth_token
        self.llm_config_path = llm_config_path

    def __enter__(self) -> str:
        self._llm_env = {key: os.environ.pop(key, None) for key in ("SAFEFILE_LLM_API_KEY", "SAFEFILE_LLM_BASE_URL", "SAFEFILE_LLM_MODEL")}
        self._temp_config_dir = None
        llm_config_path = self.llm_config_path
        if llm_config_path is None:
            self._temp_config_dir = tempfile.TemporaryDirectory()
            llm_config_path = Path(self._temp_config_dir.name) / "llm_config.json"
            llm_config_path.write_text(json.dumps({"enabled": False, "api_key": ""}), encoding="utf-8")
        self.server = create_server(self.host, 0, auth_token=self.auth_token, llm_config_path=llm_config_path)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        host, port = self.server.server_address
        if self.connect_host:
            host = self.connect_host
        return f"http://{host}:{port}"

    def __exit__(self, exc_type, exc, tb) -> None:
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)
        if self._temp_config_dir is not None:
            self._temp_config_dir.cleanup()
        for key, value in self._llm_env.items():
            if value is not None:
                os.environ[key] = value


class _running_chat_intent_llm:
    def __init__(self, response: dict) -> None:
        self.response = response
        self.requests: list[dict] = []

    def __enter__(self) -> "_running_chat_intent_llm":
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

        class FakeChatIntentLLMHandler(BaseHTTPRequestHandler):
            def do_POST(self) -> None:  # noqa: N802
                length = int(self.headers.get("Content-Length", "0"))
                payload = json.loads(self.rfile.read(length).decode("utf-8"))
                owner.requests.append(payload)
                self._send({"choices": [{"message": {"content": json.dumps(owner.response)}}]})

            def log_message(self, format: str, *args) -> None:
                return

            def _send(self, payload: dict, status: HTTPStatus = HTTPStatus.OK) -> None:
                body = json.dumps(payload).encode("utf-8")
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

        return FakeChatIntentLLMHandler


def _get(url: str) -> str:
    with urllib.request.urlopen(url, timeout=5) as response:
        return response.read().decode("utf-8")


def _get_bytes(url: str) -> tuple[bytes, str]:
    with urllib.request.urlopen(url, timeout=5) as response:
        return response.read(), response.headers.get("Content-Type", "")


def _post_json(url: str, payload: dict, headers: dict[str, str] | None = None) -> dict:
    request_headers = {"Content-Type": "application/json"}
    request_headers.update(headers or {})
    request = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers=request_headers,
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=5) as response:
        return json.loads(response.read().decode("utf-8"))


if __name__ == "__main__":
    unittest.main()
