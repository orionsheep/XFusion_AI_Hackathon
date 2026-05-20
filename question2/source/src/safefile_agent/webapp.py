from __future__ import annotations

import argparse
import hmac
import ipaddress
import json
import mimetypes
import os
import re
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urlsplit

from .executor import apply_plan, undo_run
from .jobs import ScanJobStore
from .llm import LLMConfig, OpenAICompatibleLLM, llm_config_from_payload, load_llm_config, save_llm_config, test_llm_connection
from .models import OrganizationPlan
from .planner import generate_instruction_plan, generate_plan
from .profile import UserProfile
from .scanner import scan_directory


PROJECT_ROOT = Path(__file__).resolve().parents[2]
LOCAL_ASSETS = PROJECT_ROOT / "assets"
WEB_SCAN_MAX_FILES = 1000
DEEP_SCAN_DEFAULT_MAX_FILES = 100_000
SCAN_JOBS = ScanJobStore()
ENV_WEB_AUTH_TOKEN = "SAFEFILE_WEB_AUTH_TOKEN"
CHAT_LOOKUP_EXTENSIONS = ("docx", "doc", "pdf", "pptx", "ppt", "xlsx", "xls", "txt", "md", "jpg", "png", "mp4")


def create_server(
    host: str = "127.0.0.1",
    port: int = 8765,
    auth_token: str | None = None,
    llm_config_path: str | Path | None = None,
) -> ThreadingHTTPServer:
    token = str(auth_token or os.environ.get(ENV_WEB_AUTH_TOKEN) or "").strip()
    requires_auth = _requires_auth_for_host(host)
    if requires_auth and not token:
        raise ValueError("Non-loopback Web binding requires --auth-token or SAFEFILE_WEB_AUTH_TOKEN.")
    server = ThreadingHTTPServer((host, port), SafeFileWebHandler)
    server.auth_token = token  # type: ignore[attr-defined]
    server.requires_auth = requires_auth  # type: ignore[attr-defined]
    server.llm_config_path = Path(llm_config_path) if llm_config_path else None  # type: ignore[attr-defined]
    return server


def serve(host: str = "127.0.0.1", port: int = 8765, auth_token: str | None = None) -> None:
    server = create_server(host, port, auth_token=auth_token)
    print(f"SafeFile Agent Web UI running at http://{host}:{server.server_address[1]}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping SafeFile Agent Web UI.")
    finally:
        server.server_close()


class SafeFileWebHandler(BaseHTTPRequestHandler):
    server_version = "SafeFileAgentWeb/0.1"

    def do_GET(self) -> None:  # noqa: N802
        request_path = urlsplit(self.path).path
        if request_path in {"/", "/index.html"}:
            self._send_text(INDEX_HTML, "text/html; charset=utf-8")
            return
        if request_path == "/favicon.ico":
            self._send_local_asset("safefile-logo.svg")
            return
        if request_path.startswith("/assets/"):
            self._send_local_asset(request_path.removeprefix("/assets/"))
            return
        self._send_json({"ok": False, "error": "Not found"}, HTTPStatus.NOT_FOUND)

    def do_POST(self) -> None:  # noqa: N802
        try:
            if self._requires_auth() and not self._is_authorized():
                self._send_json({"ok": False, "error": "Unauthorized"}, HTTPStatus.UNAUTHORIZED)
                return
            payload = self._read_json()
            payload.pop("_server_llm_config_path", None)
            server_config_path = getattr(self.server, "llm_config_path", None)
            if server_config_path is not None:
                payload["_server_llm_config_path"] = str(server_config_path)
            handlers = {
                "/api/analyze": _handle_analyze,
                "/api/plan": _handle_plan,
                "/api/apply": _handle_apply,
                "/api/undo": _handle_undo,
                "/api/learn": _handle_learn,
                "/api/history": _handle_history,
                "/api/chat": _handle_chat,
                "/api/deep-scan/start": _handle_deep_scan_start,
                "/api/deep-scan/status": _handle_deep_scan_status,
                "/api/llm/config": _handle_llm_config,
                "/api/llm/status": _handle_llm_status,
                "/api/llm/test": _handle_llm_test,
            }
            if self.path not in handlers:
                self._send_json({"ok": False, "error": "Not found"}, HTTPStatus.NOT_FOUND)
                return
            self._send_json(handlers[self.path](payload))
        except Exception as exc:
            self._send_json({"ok": False, "error": str(exc)}, HTTPStatus.BAD_REQUEST)

    def log_message(self, format: str, *args: Any) -> None:
        return

    def _read_json(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0"))
        if length == 0:
            return {}
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def _requires_auth(self) -> bool:
        return bool(getattr(self.server, "requires_auth", False))

    def _is_authorized(self) -> bool:
        expected = str(getattr(self.server, "auth_token", "") or "")
        supplied = self.headers.get("X-SafeFile-Token", "")
        authorization = self.headers.get("Authorization", "")
        if authorization.lower().startswith("bearer "):
            supplied = authorization[7:].strip()
        return bool(expected) and hmac.compare_digest(supplied, expected)

    def _send_json(self, payload: dict[str, Any], status: HTTPStatus = HTTPStatus.OK) -> None:
        body = json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _send_text(self, text: str, content_type: str, status: HTTPStatus = HTTPStatus.OK) -> None:
        body = text.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _send_local_asset(self, relative: str) -> None:
        relative_path = Path(unquote(relative.replace("\\", "/")))
        asset = (LOCAL_ASSETS / relative_path).resolve()
        try:
            asset.relative_to(LOCAL_ASSETS.resolve())
        except ValueError:
            self._send_json({"ok": False, "error": "Invalid asset path"}, HTTPStatus.BAD_REQUEST)
            return
        if not asset.exists() or not asset.is_file():
            self._send_json({"ok": False, "error": "Asset not found"}, HTTPStatus.NOT_FOUND)
            return
        body = asset.read_bytes()
        content_type = mimetypes.guess_type(asset.name)[0] or "application/octet-stream"
        if asset.suffix.lower() == ".svg":
            content_type = "image/svg+xml"
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", content_type)
        self.send_header("Cache-Control", "public, max-age=3600")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def _handle_analyze(payload: dict[str, Any]) -> dict[str, Any]:
    root = _require_root(payload)
    analysis = scan_directory(root, max_files=WEB_SCAN_MAX_FILES, enable_ocr=_ocr_requested(payload))
    return {"ok": True, "reply": _analysis_reply(analysis.to_dict()), "analysis": analysis.to_dict()}


def _handle_plan(payload: dict[str, Any]) -> dict[str, Any]:
    root = _require_root(payload)
    plan = generate_plan(
        scan_directory(root, max_files=WEB_SCAN_MAX_FILES, enable_ocr=_ocr_requested(payload)),
        profile=UserProfile.load(_profile_path(root)),
        llm_config=load_llm_config(_server_llm_config_path(payload)),
    )
    plan_dict = plan.to_dict()
    return {"ok": True, "reply": _plan_reply(plan_dict), "plan": plan_dict}


def _handle_apply(payload: dict[str, Any]) -> dict[str, Any]:
    root = _require_root(payload)
    plan_payload = payload.get("plan")
    if not isinstance(plan_payload, dict):
        raise ValueError("Missing plan payload.")
    confirm = bool(payload.get("confirm", False))
    result = apply_plan(root, OrganizationPlan.from_dict(plan_payload), confirm=confirm)
    folders = _folder_summary(root, result.to_dict().get("operations", []), statuses={"moved"} if confirm else {"planned"})
    reply = (
        f"已执行整理，run id 是 {result.run_id}，共处理 {len(result.operations)} 项。{_folders_reply(folders, '文件已放到')}"
        if result.executed
        else f"这是安全预览：计划执行 {len(result.operations)} 项，不会移动任何文件。{_folders_reply(folders, '将会放到')}"
    )
    return {"ok": True, "reply": reply, "result": result.to_dict(), "folders": folders}


def _handle_undo(payload: dict[str, Any]) -> dict[str, Any]:
    root = _require_root(payload)
    run_id = str(payload.get("run_id", "")).strip()
    if not run_id:
        raise ValueError("Missing run_id.")
    result = undo_run(root, run_id)
    return {"ok": True, "reply": f"已回滚 run id {run_id}，恢复 {len(result.operations)} 项。", "result": result.to_dict()}


def _handle_learn(payload: dict[str, Any]) -> dict[str, Any]:
    root = _require_root(payload)
    plan_payload = payload.get("plan")
    if not isinstance(plan_payload, dict):
        raise ValueError("Missing plan payload.")
    profile_path = _profile_path(root)
    profile = UserProfile.load(profile_path)
    for move in OrganizationPlan.from_dict(plan_payload).moves:
        profile.learn_from_acceptance(move)
    profile.save(profile_path)
    return {"ok": True, "reply": f"已学习 {len(profile.keyword_routes)} 条关键词偏好。", "profile": profile.to_dict()}


def _handle_history(payload: dict[str, Any]) -> dict[str, Any]:
    root = _require_root(payload)
    runs_dir = root / ".safefile_agent" / "runs"
    runs: list[dict[str, Any]] = []
    if runs_dir.exists():
        for path in sorted(runs_dir.glob("*.json"), key=lambda item: item.stat().st_mtime, reverse=True):
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
            except json.JSONDecodeError:
                continue
            operations = data.get("operations", [])
            statuses = sorted({operation.get("status", "") for operation in operations if operation.get("status")})
            folders = _folder_summary(root, operations, statuses={"moved"})
            runs.append(
                {
                    "run_id": data.get("run_id", path.stem),
                    "created_at": data.get("created_at", ""),
                    "operation_count": len(operations),
                    "statuses": statuses,
                    "folders": folders,
                    "report_json": str(root / ".safefile_agent" / "reports" / f"{path.stem}.json"),
                    "report_html": str(root / ".safefile_agent" / "reports" / f"{path.stem}.html"),
                }
            )
    return {"ok": True, "reply": f"找到 {len(runs)} 条执行记录。", "runs": runs}


def _handle_chat(payload: dict[str, Any]) -> dict[str, Any]:
    root = _require_root(payload)
    message = str(payload.get("message", "")).strip()
    llm_config = load_llm_config(_server_llm_config_path(payload))
    intent = _classify_chat_intent(message, llm_config)
    intent_name = intent["intent"]
    wants_lookup = intent_name == "lookup"
    wants_analyze = intent_name in {"analyze", "analyze_plan"}
    wants_plan = intent_name in {"plan", "analyze_plan"}
    response: dict[str, Any] = {"ok": True}
    analysis = None
    if wants_lookup:
        analysis = scan_directory(root, max_files=WEB_SCAN_MAX_FILES, enable_ocr=_ocr_requested(payload))
        response["analysis"] = analysis.to_dict()
        response["reply"] = _file_lookup_reply(analysis, message, set(intent.get("extensions", [])))
        return response
    if wants_analyze:
        analysis = scan_directory(root, max_files=WEB_SCAN_MAX_FILES, enable_ocr=_ocr_requested(payload))
        response["analysis"] = analysis.to_dict()
    if wants_plan:
        if analysis is None:
            analysis = scan_directory(root, max_files=WEB_SCAN_MAX_FILES, enable_ocr=_ocr_requested(payload))
        plan = generate_instruction_plan(
            analysis,
            message,
            profile=UserProfile.load(_profile_path(root)),
            llm_config=llm_config,
        )
        response["plan"] = plan.to_dict()
    if wants_analyze and wants_plan:
        response["reply"] = _plan_reply(response["plan"])
    elif wants_analyze:
        response["reply"] = _analysis_reply(response["analysis"])
    elif wants_plan:
        response["reply"] = _plan_reply(response["plan"])
    else:
        response["reply"] = "我可以帮你统计或列出指定类型文件、扫描目录、生成整理方案、预览执行、确认整理和回滚。"
    return response


def _classify_chat_intent(message: str, llm_config: LLMConfig | None) -> dict[str, Any]:
    fallback = _local_chat_intent(message)
    if not llm_config or not llm_config.enabled or not llm_config.api_key:
        return fallback
    try:
        llm_intent = OpenAICompatibleLLM(llm_config, timeout=5.0).chat_json(_chat_intent_messages(message), temperature=0, max_tokens=180)
    except Exception:
        return fallback
    return _normalize_chat_intent(llm_intent, fallback)


def _chat_intent_messages(message: str) -> list[dict[str, str]]:
    system = (
        "You classify one SafeFile Agent chat message. Return JSON only. "
        "Do not answer the user. Do not request file contents. "
        "Choose intent as one of: lookup, analyze, plan, analyze_plan, capability. "
        "lookup means the user asks how many files, what files exist, count, list, show, or inspect without asking to move/organize. "
        "plan means the user asks to organize, classify, move, create a target folder, put/store related files, or generate an organization plan. "
        "analyze means scan/analyze only. analyze_plan means scan and generate a plan. capability means general ability questions or unsupported casual chat. "
        "Normalize file type words into extensions when possible: Word/DOCX -> .docx, DOC -> .doc, PDF -> .pdf, PPT/PPTX -> .pptx, Excel/XLSX -> .xlsx, text -> .txt, Markdown -> .md. "
        "Return {\"intent\":\"lookup|analyze|plan|analyze_plan|capability\",\"extensions\":[\".docx\"],\"reason\":\"short\"}."
    )
    return [{"role": "system", "content": system}, {"role": "user", "content": message[:1000]}]


def _normalize_chat_intent(raw: dict[str, Any], fallback: dict[str, Any]) -> dict[str, Any]:
    intent = str(raw.get("intent") or "").strip().lower().replace("-", "_")
    aliases = {
        "count": "lookup",
        "list": "lookup",
        "show": "lookup",
        "inspect": "lookup",
        "scan": "analyze",
        "organize": "plan",
        "organisation": "plan",
        "organization": "plan",
        "scan_plan": "analyze_plan",
        "scan_and_plan": "analyze_plan",
        "unsupported": "capability",
        "chat": "capability",
    }
    intent = aliases.get(intent, intent)
    if intent not in {"lookup", "analyze", "plan", "analyze_plan", "capability"}:
        return fallback
    fallback_extensions = set(fallback.get("extensions", []))
    extensions = _normalize_extensions(raw.get("extensions", [])) or fallback_extensions
    return {
        "intent": intent,
        "extensions": sorted(extensions),
        "source": "llm",
    }


def _local_chat_intent(message: str) -> dict[str, Any]:
    lowered = message.lower()
    wants_lookup = _wants_file_lookup(message)
    wants_organize_action = _wants_organize_action(message)
    wants_analyze = any(token in lowered for token in ("scan", "analyze", "扫描", "分析"))
    wants_plan = any(
        token in lowered
        for token in (
            "plan",
            "organize",
            "only",
            "file",
            "files",
            "folder",
            "create",
            "put",
            "store",
            "整理",
            "方案",
            "建议",
            "分类",
            "存放",
            "文件夹",
            "目录",
            "后缀",
            "扩展名",
            "docx",
            "pdf",
            "pptx",
        )
    )
    if wants_lookup and not wants_organize_action:
        intent = "lookup"
    elif wants_analyze and wants_plan:
        intent = "analyze_plan"
    elif wants_analyze:
        intent = "analyze"
    elif wants_plan:
        intent = "plan"
    else:
        intent = "capability"
    return {
        "intent": intent,
        "extensions": sorted(_chat_extension_filters(message)),
        "source": "local",
    }


def _wants_file_lookup(message: str) -> bool:
    lowered = message.lower()
    chinese_tokens = ("多少", "几个", "几份", "数量", "统计", "查看", "看看", "有哪些", "列出", "显示")
    english_tokens = ("how many", "count", "list", "show", "find")
    return any(token in message for token in chinese_tokens) or any(token in lowered for token in english_tokens)


def _wants_organize_action(message: str) -> bool:
    lowered = message.lower()
    chinese_tokens = ("整理", "生成方案", "方案", "分类", "移动", "存放", "放到", "放进", "新建", "创建", "开一个")
    english_tokens = ("organize", "plan", "move", "put", "store", "create", "folder")
    return any(token in message for token in chinese_tokens) or any(token in lowered for token in english_tokens)


def _file_lookup_reply(analysis: Any, message: str, extensions: set[str] | None = None) -> str:
    extensions = extensions or _chat_extension_filters(message)
    if extensions:
        matches = [item for item in analysis.files if item.extension.lower() in extensions]
        label = "、".join(extension.lstrip(".").upper() for extension in sorted(extensions))
        reply = f"找到 {len(matches)} 个 {label} 文件"
        if not matches:
            return f"{reply}。"
        return f"{reply}：{_format_file_examples(matches)}"
    total = len(analysis.files)
    extensions_summary = analysis.summary.get("extensions", {})
    top_extensions = [
        f"{extension} {count} 个"
        for extension, count in sorted(extensions_summary.items(), key=lambda item: (-int(item[1]), str(item[0])))[:6]
    ]
    if top_extensions:
        return f"当前目录共扫描到 {total} 个文件。按后缀看：{'；'.join(top_extensions)}。"
    return f"当前目录共扫描到 {total} 个文件。"


def _chat_extension_filters(message: str) -> set[str]:
    lowered = message.lower()
    extensions = {f".{match.lower()}" for match in re.findall(r"\.([a-z0-9]{1,8})(?![a-z0-9])", lowered)}
    for extension in CHAT_LOOKUP_EXTENSIONS:
        if re.search(rf"(?<![a-z0-9]){re.escape(extension)}(?![a-z0-9])", lowered):
            extensions.add(f".{extension}")
    return extensions


def _normalize_extensions(values: Any) -> set[str]:
    if isinstance(values, str):
        values = re.split(r"[\s,，;；/、]+", values)
    if not isinstance(values, list):
        return set()
    extensions: set[str] = set()
    for value in values:
        extension = str(value or "").strip().lower()
        if not extension:
            continue
        if not extension.startswith("."):
            extension = f".{extension}"
        if re.fullmatch(r"\.[a-z0-9]{1,8}", extension):
            extensions.add(extension)
    return extensions


def _format_file_examples(files: list[Any], limit: int = 12) -> str:
    shown = [item.relative_path for item in files[:limit]]
    suffix = f"；另有 {len(files) - limit} 个未展示" if len(files) > limit else ""
    return "、".join(shown) + suffix + "。"


def _handle_deep_scan_start(payload: dict[str, Any]) -> dict[str, Any]:
    root = _require_root(payload)
    max_files = int(payload.get("max_files") or DEEP_SCAN_DEFAULT_MAX_FILES)
    job_id = SCAN_JOBS.start_scan(root, max_files=max_files, enable_ocr=_ocr_requested(payload))
    return {
        "ok": True,
        "reply": f"深度扫描已启动，job id 是 {job_id}。可以继续操作页面，我会在后台分批扫描。",
        "job_id": job_id,
        "job": SCAN_JOBS.get(job_id),
    }


def _handle_deep_scan_status(payload: dict[str, Any]) -> dict[str, Any]:
    job_id = str(payload.get("job_id", "")).strip()
    if not job_id:
        raise ValueError("Missing job_id.")
    try:
        job = SCAN_JOBS.get(job_id)
    except KeyError as exc:
        raise ValueError(f"Unknown job_id: {job_id}") from exc
    return {"ok": True, "reply": f"深度扫描状态：{job['status']}，已扫描 {job['scanned_files']} 个文件。", "job": job}


def _handle_llm_config(payload: dict[str, Any]) -> dict[str, Any]:
    config = save_llm_config(_web_llm_payload(payload), _server_llm_config_path(payload))
    return {"ok": True, "reply": f"LLM 已配置：{config.model}", "status": config.status()}


def _handle_llm_status(payload: dict[str, Any]) -> dict[str, Any]:
    config = load_llm_config(_server_llm_config_path(payload))
    return {"ok": True, "reply": "LLM 状态已读取。", "status": config.status()}


def _handle_llm_test(payload: dict[str, Any]) -> dict[str, Any]:
    result = test_llm_connection(llm_config_from_payload(_web_llm_payload(payload), _server_llm_config_path(payload)), timeout=20.0)
    reply = (
        f"LLM 连接成功：{result['status']['model']}，耗时 {result['latency_ms']} ms。"
        if result["ok"]
        else f"LLM 连接失败：{result.get('error', 'unknown error')}"
    )
    return {"ok": result["ok"], "reply": reply, "test": result}


def _server_llm_config_path(payload: dict[str, Any]) -> Path | None:
    raw_path = payload.get("_server_llm_config_path")
    return Path(str(raw_path)) if raw_path else None


def _web_llm_payload(payload: dict[str, Any]) -> dict[str, Any]:
    return {key: value for key, value in payload.items() if key not in {"config_path", "_server_llm_config_path"}}


def _require_root(payload: dict[str, Any]) -> Path:
    raw_root = str(payload.get("root", "")).strip()
    if not raw_root:
        raise ValueError("Missing root path.")
    root = Path(raw_root).expanduser().resolve()
    if not root.exists():
        raise FileNotFoundError(f"Root path does not exist: {root}")
    if not root.is_dir():
        raise NotADirectoryError(f"Root path is not a directory: {root}")
    return root


def _ocr_requested(payload: dict[str, Any]) -> bool:
    return bool(payload.get("ocr", False))


def _profile_path(root: Path) -> Path:
    return root / ".safefile_agent" / "profile.json"


def _analysis_reply(analysis: dict[str, Any]) -> str:
    summary = analysis["summary"]
    categories = summary.get("categories", {})
    category_text = "、".join(f"{name} {count} 个" for name, count in categories.items()) or "暂无文件"
    truncated = " 已达到快速扫描上限，结果是预览样本。" if summary.get("truncated") else ""
    skipped = ""
    if summary.get("skipped_dirs"):
        skipped = f" 已跳过生成/缓存目录：{', '.join(summary['skipped_dirs'][:6])}。"
    return f"扫描完成：共 {summary.get('total_files', 0)} 个文件，约 {summary.get('total_bytes', 0)} 字节。类型分布：{category_text}。{truncated}{skipped}"


def _plan_reply(plan: dict[str, Any]) -> str:
    moves = plan.get("moves", [])
    risky = sum(1 for move in moves if move.get("risk_level") != "safe")
    examples = "；".join(f"{move['source']} → {move['target_dir']}" for move in moves[:3])
    return f"整理方案已生成：{len(moves)} 条建议，其中 {risky} 条需要复核。" + (f" 示例：{examples}。" if examples else "")


def _folder_summary(root: Path, operations: list[dict[str, Any]], statuses: set[str]) -> list[dict[str, Any]]:
    grouped: dict[str, dict[str, Any]] = {}
    for operation in operations:
        if operation.get("status") not in statuses:
            continue
        destination = str(operation.get("destination", "")).strip()
        if not destination:
            continue
        folder = Path(destination).parent.as_posix()
        if folder in {"", "."}:
            folder = "."
        item = grouped.setdefault(
            folder,
            {
                "relative_dir": folder,
                "absolute_dir": str((root / folder).resolve()),
                "operation_count": 0,
                "files": [],
            },
        )
        item["operation_count"] += 1
        if len(item["files"]) < 5:
            item["files"].append(Path(destination).name)
    return sorted(grouped.values(), key=lambda item: (-int(item["operation_count"]), item["relative_dir"]))


def _folders_reply(folders: list[dict[str, Any]], label: str) -> str:
    if not folders:
        return ""
    examples = "；".join(f"{folder['absolute_dir']}（{folder['operation_count']}项）" for folder in folders[:5])
    extra = f"；另有 {len(folders) - 5} 个文件夹" if len(folders) > 5 else ""
    return f"\n{label}：{examples}{extra}。"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run SafeFile Agent Web UI.")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--auth-token", help="Required when binding the Web API outside localhost.")
    args = parser.parse_args(argv)
    serve(args.host, args.port, auth_token=args.auth_token)
    return 0


def _requires_auth_for_host(host: str) -> bool:
    normalized = host.strip().lower()
    if normalized == "localhost":
        return False
    try:
        return not ipaddress.ip_address(normalized.strip("[]")).is_loopback
    except ValueError:
        return True


INDEX_HTML = r"""<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>SafeFile Agent</title>
  <link rel="icon" href="/assets/safefile-logo.svg" />
  <style>
    * { box-sizing: border-box; }
    :root {
      --bg:#fff;
      --fg:#000;
      --muted:#6f6f6f;
      --line:#000;
      --panel:#e7e7e7;
      --safe:#e9f7ef;
      --review:#fff4d8;
      --danger:#000;
      --grid-line:1px;
      --mono:"IBM Plex Mono","SFMono-Regular","Cascadia Mono","Consolas",monospace;
      --sans:Inter,"Segoe UI","Microsoft YaHei",Arial,sans-serif;
    }
    body {
      margin:0;
      color:var(--fg);
      background:var(--bg);
      font-family:var(--sans);
      line-height:1.2;
      overflow-x:auto;
    }
    html, body { min-height:100%; }
    .mono, label, nav button, #status, .kicker, .button-row-label, .module-label, .metric span, summary, .pill, .move-reason, .empty, .history-folder span, .setting-row, ul {
      font-family:var(--mono);
      font-size:11px;
      letter-spacing:.08em;
      text-transform:uppercase;
    }
    header {
      position:sticky;
      top:0;
      z-index:10;
      display:grid;
      grid-template-columns:minmax(210px,2fr) minmax(360px,7fr) minmax(170px,2fr);
      width:100%;
      background:var(--bg);
      border-bottom:var(--grid-line) solid var(--line);
    }
    .brand, nav, #status {
      min-height:62px;
      border-right:var(--grid-line) solid var(--line);
    }
    .brand {
      display:flex;
      align-items:center;
      gap:12px;
      padding:14px 24px;
    }
    .brand img { width:30px; height:30px; }
    h1 {
      margin:0;
      font-size:24px;
      font-weight:900;
      letter-spacing:-.06em;
      text-transform:uppercase;
    }
    nav {
      display:grid;
      grid-template-columns:repeat(6,minmax(0,1fr));
    }
    nav button {
      min-width:0;
      border:0;
      border-right:var(--grid-line) solid var(--line);
      border-radius:0;
      padding:0 12px;
      color:var(--fg);
      background:var(--bg);
      cursor:pointer;
      white-space:nowrap;
    }
    nav button:last-child { border-right:0; }
    nav button.active, nav button:hover {
      color:var(--fg);
      background:var(--panel);
    }
    #status {
      display:flex;
      align-items:center;
      justify-content:space-between;
      gap:12px;
      min-width:0;
      padding:0 24px;
      color:var(--bg);
      background:var(--fg);
    }
    #status::before { content:"SYSTEM_STATUS"; color:var(--muted); }
    main {
      min-height:calc(100vh - 62px);
      display:grid;
      grid-template-columns:minmax(330px,34%) minmax(0,1fr);
      border-left:var(--grid-line) solid var(--line);
    }
    .chat {
      display:grid;
      grid-template-rows:auto minmax(260px,1fr) auto;
      min-height:calc(100vh - 62px);
      border-right:var(--grid-line) solid var(--line);
      background:var(--bg);
    }
    .command-block, .composer-block, .workspace-block, .panel, .hero-panel, .metric, .table-wrap {
      border-bottom:var(--grid-line) solid var(--line);
    }
    .command-block, .composer-block, .workspace-block, .panel, .hero-panel, .metric {
      padding:24px;
    }
    .workspace {
      min-width:0;
      background:var(--bg);
    }
    label {
      display:block;
      margin-bottom:12px;
      color:var(--fg);
    }
    input, textarea, select {
      width:100%;
      border:var(--grid-line) solid var(--line);
      border-radius:0;
      padding:12px 14px;
      color:var(--fg);
      background:var(--bg);
      font:inherit;
      outline:none;
    }
    input:focus, textarea:focus, select:focus { box-shadow:inset 0 0 0 2px var(--fg); }
    textarea {
      min-height:112px;
      resize:vertical;
    }
    button {
      min-height:44px;
      border:var(--grid-line) solid var(--line);
      border-radius:0;
      padding:10px 14px;
      color:var(--bg);
      background:var(--fg);
      font:inherit;
      font-weight:800;
      cursor:pointer;
    }
    button.secondary {
      color:var(--fg);
      background:var(--bg);
      border-color:var(--line);
    }
    button.warning {
      color:var(--bg);
      background:var(--fg);
    }
    button:hover:not(:disabled) { filter:invert(1); }
    button:disabled { cursor:not-allowed; opacity:.56; }
    button.is-loading::before {
      content:"";
      display:inline-block;
      width:12px;
      height:12px;
      margin-right:8px;
      border:2px solid currentColor;
      border-right-color:transparent;
      border-radius:50%;
      vertical-align:-2px;
      animation:spin .8s linear infinite;
    }
    .control-row {
      display:grid;
      grid-template-columns:minmax(0,1fr) auto;
      gap:0;
    }
    .control-row input { border-right:0; }
    .quick-actions {
      display:grid;
      grid-template-columns:1fr 1fr;
      gap:0;
      margin-top:12px;
    }
    .quick-actions button { border-right:0; border-bottom:0; }
    .quick-actions button:nth-child(2n) { border-right:var(--grid-line) solid var(--line); }
    .operation-progress {
      margin:12px 0 0;
      border:var(--grid-line) solid var(--line);
      padding:12px;
      color:var(--fg);
      background:var(--panel);
      font-size:12px;
    }
    .progress-line {
      display:flex;
      justify-content:space-between;
      gap:12px;
      align-items:center;
      margin-bottom:10px;
      font-family:var(--mono);
      font-size:11px;
      letter-spacing:.08em;
      text-transform:uppercase;
    }
    .progress-bar {
      height:8px;
      overflow:hidden;
      border:var(--grid-line) solid var(--line);
      background:var(--bg);
    }
    .progress-bar::before {
      content:"";
      display:block;
      width:36%;
      height:100%;
      background:var(--fg);
      animation:progressSlide 1.1s steps(4,end) infinite;
    }
    .feed {
      overflow:auto;
      border-bottom:var(--grid-line) solid var(--line);
      background:var(--bg);
      padding:16px;
    }
    .bubble {
      max-width:94%;
      margin:0 0 12px;
      border:var(--grid-line) solid var(--line);
      padding:12px 14px;
      line-height:1.5;
      font-size:14px;
      white-space:pre-wrap;
      background:var(--bg);
    }
    .assistant { color:var(--fg); background:var(--bg); }
    .user { margin-left:auto; color:var(--bg); background:var(--fg); }
    .page-view { display:none; min-height:calc(100vh - 62px); }
    .page-view.active { display:block; }
    .page-head {
      display:grid;
      grid-template-columns:minmax(0,1fr) auto;
      align-items:stretch;
      border-bottom:var(--grid-line) solid var(--line);
      background:var(--panel);
    }
    .page-head > div { padding:20px 24px; }
    .page-head h2 {
      margin:0;
      font-size:32px;
      font-weight:900;
      letter-spacing:-.05em;
      text-transform:uppercase;
    }
    .page-head p {
      margin:8px 0 0;
      max-width:720px;
      color:var(--fg);
      font-family:var(--mono);
      font-size:11px;
      letter-spacing:.08em;
      text-transform:uppercase;
    }
    .page-head button {
      align-self:stretch;
      border-top:0;
      border-bottom:0;
      border-right:0;
      min-width:150px;
    }
    .hero-panel {
      display:grid;
      grid-template-columns:minmax(0,1.1fr) minmax(260px,.9fr);
      gap:0;
      min-height:310px;
      padding:0;
      background:var(--bg);
    }
    .hero-copy, .hero-ops { padding:32px 24px; }
    .hero-copy { border-right:var(--grid-line) solid var(--line); }
    .hero-title {
      margin:0;
      max-width:720px;
      font-size:clamp(50px,7vw,108px);
      font-weight:900;
      letter-spacing:-.07em;
      line-height:.86;
      text-transform:uppercase;
    }
    .hero-copy p {
      max-width:540px;
      margin:28px 0 0;
      font-size:20px;
      line-height:1.22;
    }
    .kicker, .button-row-label, .module-label { color:var(--fg); }
    .hero-ops {
      display:flex;
      flex-direction:column;
      justify-content:flex-end;
      gap:24px;
    }
    .metrics {
      display:grid;
      grid-template-columns:repeat(4,minmax(0,1fr));
    }
    .metric {
      min-height:130px;
      border-right:var(--grid-line) solid var(--line);
      background:var(--bg);
    }
    .metric:last-child { border-right:0; }
    .metric strong {
      display:block;
      margin-bottom:22px;
      font-size:46px;
      font-weight:400;
      letter-spacing:-.04em;
    }
    .metric span { color:var(--fg); }
    .workflow-actions {
      display:grid;
      grid-template-columns:repeat(7,minmax(110px,1fr));
      border-bottom:var(--grid-line) solid var(--line);
    }
    .workflow-actions button {
      border-top:0;
      border-left:0;
      border-bottom:0;
      border-right:var(--grid-line) solid var(--line);
    }
    .workflow-actions button:last-child { border-right:0; }
    .hidden { display:none !important; }
    .table-wrap {
      overflow:auto;
      background:var(--bg);
      padding:0;
    }
    .risk-section {
      border-bottom:var(--grid-line) solid var(--line);
      margin:0;
      overflow:hidden;
    }
    .risk-section > summary {
      cursor:pointer;
      padding:16px 24px;
      background:var(--panel);
      font-weight:800;
      list-style-position:inside;
    }
    .risk-section.review > summary { background:var(--review); }
    .risk-section.safe > summary { background:var(--safe); }
    .target-group {
      margin:0;
      border-top:var(--grid-line) solid var(--line);
      background:var(--bg);
    }
    .target-group > summary {
      cursor:pointer;
      padding:14px 24px;
      font-weight:800;
      list-style-position:inside;
    }
    .move-row {
      display:grid;
      grid-template-columns:minmax(180px,1fr) 86px 64px;
      gap:12px;
      align-items:start;
      padding:12px 24px;
      border-top:var(--grid-line) solid var(--line);
      font-size:13px;
    }
    .move-path {
      min-width:0;
      overflow:hidden;
      text-overflow:ellipsis;
      white-space:nowrap;
    }
    .move-reason {
      grid-column:1 / -1;
      color:var(--muted);
      line-height:1.45;
      text-transform:none;
    }
    .pill {
      display:inline-flex;
      align-items:center;
      justify-content:center;
      min-height:24px;
      border:var(--grid-line) solid var(--line);
      padding:2px 8px;
      font-weight:800;
    }
    .pill.safe { color:var(--fg); background:var(--safe); }
    .pill.review { color:var(--fg); background:var(--review); }
    .empty {
      padding:36px 24px;
      color:var(--muted);
      text-align:left;
    }
    .history-layout {
      display:grid;
      grid-template-columns:minmax(0,1fr) 300px;
    }
    .history-layout > .panel:first-child { border-right:var(--grid-line) solid var(--line); }
    .panel {
      background:var(--bg);
      border-right:0;
    }
    .panel strong {
      display:block;
      margin-bottom:16px;
      font-size:18px;
      font-weight:900;
      text-transform:uppercase;
    }
    .history-list {
      display:grid;
      gap:0;
      max-height:calc(100vh - 180px);
      overflow:auto;
      border-top:var(--grid-line) solid var(--line);
    }
    .history-item {
      border-bottom:var(--grid-line) solid var(--line);
      padding:0;
      font-size:12px;
      background:var(--bg);
    }
    .history-item summary {
      cursor:pointer;
      padding:14px 0;
      font-weight:800;
      color:var(--fg);
    }
    .history-folder {
      border-top:var(--grid-line) solid var(--line);
      padding:10px 0;
      background:var(--bg);
    }
    .history-folder strong, .history-folder span {
      display:block;
      overflow-wrap:anywhere;
      line-height:1.4;
    }
    .history-folder strong { color:var(--fg); }
    .history-folder span {
      color:var(--muted);
      margin-top:4px;
      text-transform:none;
    }
    .settings-grid {
      display:grid;
      grid-template-columns:repeat(2,minmax(0,1fr));
    }
    .settings-grid > .panel:first-child { border-right:var(--grid-line) solid var(--line); }
    .setting-row {
      display:flex;
      gap:10px;
      align-items:center;
      margin-bottom:14px;
      color:var(--fg);
      text-transform:none;
    }
    .setting-row input { width:auto; }
    .model-config {
      display:grid;
      gap:0;
      margin-top:12px;
    }
    .model-config input, .model-config select, .model-config button {
      border-bottom:0;
    }
    .model-config > :last-child { border-bottom:var(--grid-line) solid var(--line); }
    ul {
      margin:0;
      padding-left:18px;
      color:var(--fg);
      line-height:1.8;
      text-transform:none;
    }
    body[data-ui-style="focused-dashboard"] {
      --bg:#f6f8fb;
      --fg:#17202a;
      --muted:#667085;
      --line:#d7dde8;
      --panel:#ffffff;
      --soft:#eef5f3;
      --accent:#0f766e;
      --blue:#2457c5;
      --safe:#e7f7ef;
      --review:#fff4d8;
      background:var(--bg);
    }
    body[data-ui-style="focused-dashboard"] header {
      grid-template-columns:minmax(230px,280px) minmax(420px,1fr) minmax(160px,220px);
      border-bottom:1px solid var(--line);
      box-shadow:0 1px 0 rgba(23,32,42,.02);
    }
    body[data-ui-style="focused-dashboard"] .brand,
    body[data-ui-style="focused-dashboard"] nav,
    body[data-ui-style="focused-dashboard"] #status {
      min-height:68px;
      border-right:1px solid var(--line);
    }
    body[data-ui-style="focused-dashboard"] .brand { background:#fff; }
    body[data-ui-style="focused-dashboard"] .brand img { width:36px; height:36px; }
    body[data-ui-style="focused-dashboard"] h1 {
      font-size:20px;
      letter-spacing:-.03em;
      text-transform:none;
    }
    body[data-ui-style="focused-dashboard"] nav {
      display:flex;
      align-items:center;
      justify-content:center;
      gap:8px;
      padding:0 16px;
      background:#fff;
    }
    body[data-ui-style="focused-dashboard"] nav button {
      min-height:38px;
      border:1px solid transparent;
      border-radius:8px;
      padding:0 14px;
      font-family:var(--sans);
      font-size:14px;
      font-weight:700;
      letter-spacing:0;
      text-transform:none;
      color:#344054;
      background:transparent;
    }
    body[data-ui-style="focused-dashboard"] nav button.active,
    body[data-ui-style="focused-dashboard"] nav button:hover {
      color:var(--accent);
      background:#eaf7f4;
      border-color:#b8e0d8;
    }
    body[data-ui-style="focused-dashboard"] #status {
      justify-content:center;
      color:#fff;
      background:#17202a;
      font-family:var(--sans);
      font-size:14px;
      letter-spacing:0;
      text-transform:none;
    }
    body[data-ui-style="focused-dashboard"] #status::before { content:none; }
    .focus-layout {
      min-height:calc(100vh - 68px);
      display:grid;
      grid-template-columns:minmax(340px,390px) minmax(0,1fr);
      gap:0;
      border-left:0;
      background:var(--bg);
    }
    .notebook-layout {
      --source-width:300px;
      --results-width:420px;
      --chat-feed-height:44vh;
      height:calc(100vh - 68px);
      min-height:640px;
      width:max(100%, 980px);
      display:grid;
      grid-template-columns:var(--source-width) 8px minmax(380px,1fr) 8px var(--results-width);
      gap:0;
      border-left:0;
      background:var(--bg);
    }
    .source-library,
    .chat-column,
    .results-column {
      min-width:0;
      height:100%;
      min-height:0;
    }
    .source-library {
      display:flex;
      flex-direction:column;
      gap:14px;
      padding:18px;
      border-right:1px solid var(--line);
      background:#fff;
      overflow:auto;
    }
    .source-head h2,
    .result-head h2 {
      margin:0;
      font-size:20px;
      font-weight:900;
      letter-spacing:-.02em;
    }
    .source-head p,
    .result-head p {
      margin:8px 0 0;
      color:var(--muted);
      font-size:13px;
      line-height:1.45;
    }
    .source-card {
      border:1px solid var(--line);
      border-radius:10px;
      background:#fff;
      padding:14px;
    }
    .source-drop {
      display:grid;
      place-items:center;
      min-height:132px;
      border:1px dashed #98a2b3;
      border-radius:10px;
      background:#f8fafc;
      color:#344054;
      text-align:center;
      padding:18px;
      transition:border-color .15s ease, background .15s ease;
    }
    .source-drop.is-over {
      border-color:var(--accent);
      background:#eaf7f4;
    }
    .source-drop strong {
      display:block;
      margin-bottom:8px;
      font-size:16px;
    }
    .source-drop span {
      display:block;
      color:var(--muted);
      font-size:13px;
      line-height:1.45;
    }
    .source-list {
      display:grid;
      gap:8px;
      margin:0;
      padding:0;
      list-style:none;
    }
    .source-list li {
      min-width:0;
      overflow:hidden;
      text-overflow:ellipsis;
      white-space:nowrap;
      border:1px solid var(--line);
      border-radius:8px;
      padding:10px 12px;
      background:#f8fafc;
      color:#344054;
      font-size:13px;
    }
    .source-list .empty-source {
      color:var(--muted);
      border-style:dashed;
      background:#fff;
    }
    .column-resizer {
      position:relative;
      z-index:4;
      cursor:col-resize;
      background:var(--bg);
      border-right:1px solid var(--line);
      border-left:1px solid transparent;
    }
    .column-resizer::after {
      content:"";
      position:absolute;
      top:50%;
      left:50%;
      width:2px;
      height:42px;
      border-radius:999px;
      background:#c8d0dc;
      transform:translate(-50%,-50%);
    }
    .column-resizer:hover,
    .column-resizer.is-dragging {
      background:#eaf7f4;
      border-left-color:#b8e0d8;
      border-right-color:#b8e0d8;
    }
    .column-resizer:hover::after,
    .column-resizer.is-dragging::after {
      background:var(--accent);
    }
    .results-column {
      overflow:auto;
      padding:18px;
      background:var(--bg);
    }
    .chat-column .feed {
      min-height:0;
    }
    .chat-row-resizer {
      position:relative;
      z-index:3;
      min-height:8px;
      cursor:row-resize;
      background:var(--bg);
      border-bottom:1px solid var(--line);
    }
    .chat-row-resizer::after {
      content:"";
      position:absolute;
      top:50%;
      left:50%;
      width:42px;
      height:2px;
      border-radius:999px;
      background:#c8d0dc;
      transform:translate(-50%,-50%);
    }
    .chat-row-resizer:hover,
    .chat-row-resizer.is-dragging {
      background:#eaf7f4;
    }
    .chat-row-resizer:hover::after,
    .chat-row-resizer.is-dragging::after {
      background:var(--accent);
    }
    .result-head {
      margin-bottom:14px;
      border:1px solid var(--line);
      border-radius:10px;
      background:#fff;
      padding:16px;
    }
    .results-column .page-head {
      margin-bottom:12px;
    }
    .results-column .metrics {
      margin-top:12px;
    }
    .results-column .metrics,
    body[data-ui-style="focused-dashboard"] .results-column .metrics {
      grid-template-columns:repeat(2,minmax(0,1fr));
    }
    .results-column .history-layout,
    body[data-ui-style="focused-dashboard"] .results-column .history-layout,
    .results-column .settings-grid,
    body[data-ui-style="focused-dashboard"] .results-column .settings-grid {
      grid-template-columns:1fr;
    }
    .layout-dragging {
      user-select:none;
      cursor:col-resize;
    }
    body[data-ui-style="focused-dashboard"] .chat {
      min-height:calc(100vh - 68px);
      border-right:1px solid var(--line);
      background:#fff;
    }
    body[data-ui-style="focused-dashboard"] .chat-column {
      display:grid;
      grid-template-rows:minmax(180px,var(--chat-feed-height)) 8px auto minmax(0,1fr);
      height:100%;
      min-height:0;
    }
    body[data-ui-style="focused-dashboard"] .command-block,
    body[data-ui-style="focused-dashboard"] .composer-block,
    body[data-ui-style="focused-dashboard"] .panel,
    body[data-ui-style="focused-dashboard"] .metric,
    body[data-ui-style="focused-dashboard"] .table-wrap {
      border-bottom:1px solid var(--line);
      padding:20px;
    }
    body[data-ui-style="focused-dashboard"] .kicker,
    body[data-ui-style="focused-dashboard"] .button-row-label,
    body[data-ui-style="focused-dashboard"] .module-label {
      font-family:var(--mono);
      font-size:11px;
      letter-spacing:.08em;
      color:#667085;
      text-transform:uppercase;
    }
    body[data-ui-style="focused-dashboard"] label {
      margin-top:12px;
      margin-bottom:8px;
      font-family:var(--sans);
      font-size:13px;
      font-weight:800;
      letter-spacing:0;
      text-transform:none;
      color:#344054;
    }
    body[data-ui-style="focused-dashboard"] input,
    body[data-ui-style="focused-dashboard"] textarea,
    body[data-ui-style="focused-dashboard"] select {
      border:1px solid var(--line);
      border-radius:8px;
      background:#fff;
    }
    body[data-ui-style="focused-dashboard"] textarea { min-height:104px; }
    body[data-ui-style="focused-dashboard"] button {
      border:1px solid #17202a;
      border-radius:8px;
      color:#fff;
      background:#17202a;
    }
    body[data-ui-style="focused-dashboard"] button.secondary {
      color:#17202a;
      background:#fff;
      border-color:var(--line);
    }
    body[data-ui-style="focused-dashboard"] button:hover:not(:disabled) { filter:none; border-color:var(--accent); box-shadow:0 0 0 3px rgba(15,118,110,.12); }
    body[data-ui-style="focused-dashboard"] .control-row { gap:8px; }
    body[data-ui-style="focused-dashboard"] .control-row input { border-right:1px solid var(--line); }
    body[data-ui-style="focused-dashboard"] .quick-actions {
      grid-template-columns:1.1fr 1fr 1fr;
      gap:8px;
    }
    body[data-ui-style="focused-dashboard"] .quick-actions button,
    body[data-ui-style="focused-dashboard"] .quick-actions button:nth-child(2n) {
      border:1px solid var(--line);
    }
    body[data-ui-style="focused-dashboard"] .quick-actions button:first-child {
      color:#fff;
      background:var(--accent);
      border-color:var(--accent);
    }
    body[data-ui-style="focused-dashboard"] .feed {
      border-bottom:1px solid var(--line);
      background:#f8fafc;
      padding:16px;
    }
    body[data-ui-style="focused-dashboard"] .bubble {
      border:1px solid var(--line);
      border-radius:8px;
      box-shadow:0 1px 2px rgba(23,32,42,.04);
    }
    body[data-ui-style="focused-dashboard"] .user {
      background:var(--accent);
      border-color:var(--accent);
    }
    body[data-ui-style="focused-dashboard"] .workspace {
      background:var(--bg);
    }
    body[data-ui-style="focused-dashboard"] .results-column.workspace {
      padding:18px;
    }
    body[data-ui-style="focused-dashboard"] .page-view {
      min-height:calc(100vh - 116px);
    }
    body[data-ui-style="focused-dashboard"] .page-head {
      border:1px solid var(--line);
      border-radius:10px;
      background:#fff;
      margin-bottom:16px;
      overflow:hidden;
    }
    body[data-ui-style="focused-dashboard"] .page-head > div { padding:18px 20px; }
    body[data-ui-style="focused-dashboard"] .page-head h2 {
      font-size:24px;
      letter-spacing:-.02em;
      text-transform:none;
    }
    body[data-ui-style="focused-dashboard"] .page-head p {
      color:var(--muted);
      font-family:var(--sans);
      font-size:14px;
      letter-spacing:0;
      text-transform:none;
    }
    body[data-ui-style="focused-dashboard"] .hero-panel {
      display:grid;
      grid-template-columns:minmax(0,1.2fr) minmax(240px,.8fr);
      gap:16px;
      min-height:0;
      padding:0;
      border:0;
      background:transparent;
      margin-bottom:16px;
    }
    body[data-ui-style="focused-dashboard"] .hero-copy,
    body[data-ui-style="focused-dashboard"] .hero-ops {
      border:1px solid var(--line);
      border-radius:10px;
      background:#fff;
      padding:28px;
    }
    body[data-ui-style="focused-dashboard"] .hero-title {
      max-width:760px;
      margin-top:10px;
      font-size:clamp(34px,4.6vw,62px);
      line-height:1.02;
      letter-spacing:-.045em;
      text-transform:none;
    }
    body[data-ui-style="focused-dashboard"] .hero-copy p {
      max-width:620px;
      margin-top:14px;
      color:#475467;
      font-size:17px;
      line-height:1.5;
    }
    body[data-ui-style="focused-dashboard"] .hero-ops {
      display:grid;
      align-content:stretch;
      gap:12px;
    }
    .visual-flow {
      display:grid;
      gap:10px;
      margin:0;
      padding:0;
      list-style:none;
    }
    .visual-flow li {
      display:grid;
      grid-template-columns:44px minmax(0,1fr);
      gap:12px;
      align-items:center;
      padding:12px 0;
      border-bottom:1px solid var(--line);
    }
    .visual-flow li:last-child { border-bottom:0; }
    .visual-flow strong {
      display:grid;
      place-items:center;
      width:44px;
      height:44px;
      border-radius:999px;
      background:#17202a;
      color:#fff;
      font-size:16px;
      letter-spacing:0;
    }
    .visual-flow span {
      color:#344054;
      font-size:15px;
      font-weight:800;
      line-height:1.35;
    }
    .capability-strip {
      display:grid;
      grid-template-columns:repeat(3,minmax(0,1fr));
      gap:12px;
      margin-bottom:16px;
    }
    .capability-card {
      min-height:116px;
      border:1px solid var(--line);
      border-radius:10px;
      background:#fff;
      padding:16px;
      display:grid;
      align-content:start;
      gap:10px;
    }
    .capability-card strong {
      font-size:18px;
      font-weight:900;
      letter-spacing:-.02em;
    }
    .capability-card span {
      color:#475467;
      font-size:14px;
      line-height:1.45;
    }
    body[data-ui-style="focused-dashboard"] .metrics {
      gap:12px;
      grid-template-columns:repeat(4,minmax(0,1fr));
    }
    body[data-ui-style="focused-dashboard"] .metric {
      min-height:116px;
      border:1px solid var(--line);
      border-radius:10px;
      background:#fff;
    }
    body[data-ui-style="focused-dashboard"] .metric strong {
      margin-bottom:12px;
      font-size:34px;
      font-weight:900;
    }
    body[data-ui-style="focused-dashboard"] .metric span {
      color:#667085;
      font-family:var(--sans);
      font-size:13px;
      letter-spacing:0;
      text-transform:none;
    }
    body[data-ui-style="focused-dashboard"] .workflow-actions {
      display:flex;
      flex-wrap:wrap;
      gap:8px;
      border:0;
      margin-bottom:12px;
    }
    body[data-ui-style="focused-dashboard"] .workflow-actions button {
      border:1px solid var(--line);
    }
    body[data-ui-style="focused-dashboard"] .table-wrap,
    body[data-ui-style="focused-dashboard"] .panel {
      border:1px solid var(--line);
      border-radius:10px;
      background:#fff;
      overflow:hidden;
    }
    body[data-ui-style="focused-dashboard"] .risk-section,
    body[data-ui-style="focused-dashboard"] .target-group,
    body[data-ui-style="focused-dashboard"] .move-row,
    body[data-ui-style="focused-dashboard"] .history-item,
    body[data-ui-style="focused-dashboard"] .history-folder {
      border-color:var(--line);
    }
    body[data-ui-style="focused-dashboard"] .risk-section > summary,
    body[data-ui-style="focused-dashboard"] .target-group > summary {
      font-family:var(--sans);
      font-size:14px;
      letter-spacing:0;
      text-transform:none;
    }
    body[data-ui-style="focused-dashboard"] .move-reason {
      font-family:var(--sans);
      font-size:13px;
      letter-spacing:0;
    }
    body[data-ui-style="focused-dashboard"] .history-layout,
    body[data-ui-style="focused-dashboard"] .settings-grid {
      gap:16px;
      grid-template-columns:minmax(0,1fr) minmax(280px,360px);
    }
    body[data-ui-style="focused-dashboard"] .history-layout > .panel:first-child,
    body[data-ui-style="focused-dashboard"] .settings-grid > .panel:first-child {
      border-right:1px solid var(--line);
    }
    .target-summary {
      display:grid;
      grid-template-columns:minmax(0,1fr) auto;
      gap:12px;
      align-items:center;
      padding:12px 14px;
      border-top:1px solid var(--line);
      background:#fff;
    }
    .target-summary strong {
      display:block;
      overflow:hidden;
      text-overflow:ellipsis;
      white-space:nowrap;
      font-size:14px;
    }
    .target-summary span {
      display:block;
      margin-top:4px;
      color:var(--muted);
      font-size:12px;
    }
    .target-summary button {
      min-height:34px;
      padding:6px 10px;
      font-size:13px;
    }
    .plan-dialog-backdrop {
      position:fixed;
      inset:0;
      z-index:50;
      display:grid;
      place-items:center;
      padding:24px;
      background:rgba(23,32,42,.28);
    }
    .plan-dialog {
      width:min(860px, calc(100vw - 48px));
      max-height:min(720px, calc(100vh - 48px));
      display:grid;
      grid-template-rows:auto minmax(0,1fr);
      border:1px solid var(--line);
      border-radius:10px;
      background:#fff;
      box-shadow:0 24px 80px rgba(23,32,42,.22);
      overflow:hidden;
    }
    .plan-dialog-head {
      display:grid;
      grid-template-columns:minmax(0,1fr) auto;
      gap:16px;
      align-items:center;
      padding:16px;
      border-bottom:1px solid var(--line);
    }
    .plan-dialog-head h3 {
      margin:0;
      overflow:hidden;
      text-overflow:ellipsis;
      white-space:nowrap;
      font-size:18px;
      font-weight:900;
    }
    .plan-dialog-body {
      min-height:0;
      overflow:auto;
    }
    body[data-ui-style="encrypted-workspace"] {
      --bg:#eef1f4;
      --fg:#1f211d;
      --muted:#687284;
      --line:#d8dee8;
      --panel:#ffffff;
      --soft:#e8edf3;
      --accent:#f4cc55;
      --accent-dark:#2d2c24;
      --safe:#e6f3df;
      --review:#fff0c6;
      margin:0;
      color:var(--fg);
      background:var(--bg);
      overflow:hidden;
    }
    body[data-ui-style="encrypted-workspace"] .encrypted-shell {
      min-height:100vh;
      width:100%;
      display:grid;
      grid-template-columns:72px minmax(960px,1fr);
      border:0;
      background:var(--bg);
    }
    body[data-ui-style="encrypted-workspace"] .app-rail {
      display:flex;
      flex-direction:column;
      align-items:center;
      gap:14px;
      padding:18px 10px;
      color:#f7f9fc;
      background:#191a16;
    }
    body[data-ui-style="encrypted-workspace"] .rail-orb {
      display:grid;
      place-items:center;
      width:46px;
      height:46px;
      border:1px solid rgba(255,255,255,.18);
      border-radius:50%;
      background:var(--accent);
      color:#191a16;
      font-weight:900;
    }
    body[data-ui-style="encrypted-workspace"] .rail-orb img {
      width:28px;
      height:28px;
      display:block;
      mix-blend-mode:multiply;
    }
    body[data-ui-style="encrypted-workspace"] nav {
      display:flex;
      flex-direction:column;
      gap:10px;
      width:100%;
      min-height:0;
      border:0;
      background:transparent;
    }
    body[data-ui-style="encrypted-workspace"] nav button,
    body[data-ui-style="encrypted-workspace"] #languageToggle {
      width:48px;
      min-width:0;
      min-height:48px;
      border:0;
      border-radius:16px;
      padding:0;
      display:grid;
      place-items:center;
      color:#d5dbe5;
      background:transparent;
      font-family:var(--sans);
      font-size:0;
      letter-spacing:0;
      text-transform:none;
    }
    body[data-ui-style="encrypted-workspace"] nav button::before,
    body[data-ui-style="encrypted-workspace"] #languageToggle::before {
      content:attr(data-icon);
      font-size:19px;
      line-height:1;
    }
    body[data-ui-style="encrypted-workspace"] #languageToggle::before {
      content:attr(data-lang-icon);
      font-size:13px;
      font-weight:900;
    }
    body[data-ui-style="encrypted-workspace"] nav button.active,
    body[data-ui-style="encrypted-workspace"] nav button:hover,
    body[data-ui-style="encrypted-workspace"] #languageToggle:hover {
      color:#191a16;
      background:var(--accent);
      filter:none;
      box-shadow:none;
    }
    body[data-ui-style="encrypted-workspace"] .rail-spacer {
      flex:1;
    }
    body[data-ui-style="encrypted-workspace"] #status {
      display:none;
      width:48px;
      min-height:48px;
      writing-mode:horizontal-tb;
      transform:none;
      border:0;
      border-radius:16px;
      padding:0;
      justify-content:center;
      color:#191a16;
      background:#f7f9fc;
      font-family:var(--sans);
      font-size:0;
      font-weight:800;
      letter-spacing:0;
      text-transform:none;
      overflow:hidden;
    }
    body[data-ui-style="encrypted-workspace"] #status::before {
      content:none;
    }
    body[data-ui-style="encrypted-workspace"] .workspace-canvas {
      --source-width:286px;
      --results-width:600px;
      --chat-feed-height:42vh;
      height:100vh;
      min-height:680px;
      display:grid;
      grid-template-columns:var(--source-width) 10px minmax(380px,1fr) 10px var(--results-width);
      border:0;
      background:var(--bg);
      overflow:hidden;
    }
    body[data-ui-style="encrypted-workspace"] .vault-panel,
    body[data-ui-style="encrypted-workspace"] .chat-column,
    body[data-ui-style="encrypted-workspace"] .workspace-stage {
      min-width:0;
      height:100%;
      min-height:0;
    }
    body[data-ui-style="encrypted-workspace"] .vault-panel {
      display:flex;
      flex-direction:column;
      gap:16px;
      padding:22px;
      border-right:1px solid var(--line);
      background:var(--panel);
      overflow:auto;
    }
    body[data-ui-style="encrypted-workspace"] .vault-brand {
      display:grid;
      gap:6px;
      padding:2px 0 8px;
    }
    body[data-ui-style="encrypted-workspace"] .vault-logo {
      font-size:28px;
      font-weight:900;
      letter-spacing:-.05em;
    }
    body[data-ui-style="encrypted-workspace"] .vault-kicker,
    body[data-ui-style="encrypted-workspace"] .workspace-crumbs,
    body[data-ui-style="encrypted-workspace"] .workspace-search span,
    body[data-ui-style="encrypted-workspace"] .file-card small,
    body[data-ui-style="encrypted-workspace"] .card-kicker {
      font-family:var(--mono);
      font-size:11px;
      letter-spacing:.08em;
      text-transform:uppercase;
      color:var(--muted);
    }
    body[data-ui-style="encrypted-workspace"] .source-head h2,
    body[data-ui-style="encrypted-workspace"] .result-head h2 {
      margin:0;
      font-size:18px;
      font-weight:900;
      letter-spacing:-.02em;
    }
    body[data-ui-style="encrypted-workspace"] .source-head p,
    body[data-ui-style="encrypted-workspace"] .result-head p {
      margin:8px 0 0;
      color:var(--muted);
      font-size:13px;
      line-height:1.45;
    }
    body[data-ui-style="encrypted-workspace"] .source-card,
    body[data-ui-style="encrypted-workspace"] .source-drop,
    body[data-ui-style="encrypted-workspace"] .result-head,
    body[data-ui-style="encrypted-workspace"] .page-head,
    body[data-ui-style="encrypted-workspace"] .panel,
    body[data-ui-style="encrypted-workspace"] .table-wrap,
    body[data-ui-style="encrypted-workspace"] .metric {
      border:1px solid var(--line);
      border-radius:8px;
      background:#fff;
      box-shadow:none;
      overflow:hidden;
    }
    body[data-ui-style="encrypted-workspace"] .source-card {
      padding:14px;
    }
    body[data-ui-style="encrypted-workspace"] label {
      margin:0 0 8px;
      color:var(--muted);
      font-family:var(--sans);
      font-size:13px;
      font-weight:800;
      letter-spacing:0;
      text-transform:none;
    }
    body[data-ui-style="encrypted-workspace"] input,
    body[data-ui-style="encrypted-workspace"] textarea,
    body[data-ui-style="encrypted-workspace"] select {
      border:1px solid var(--line);
      border-radius:8px;
      background:#fff;
      color:var(--fg);
    }
    body[data-ui-style="encrypted-workspace"] button {
      border:1px solid #24251f;
      border-radius:8px;
      color:#fff;
      background:#24251f;
    }
    body[data-ui-style="encrypted-workspace"] button.secondary {
      color:#24251f;
      background:#fff;
      border-color:var(--line);
    }
    body[data-ui-style="encrypted-workspace"] button.warning {
      color:#24251f;
      background:var(--accent);
      border-color:#e0ba40;
    }
    body[data-ui-style="encrypted-workspace"] button:hover:not(:disabled) {
      filter:none;
      transform:translateY(-1px);
      box-shadow:0 10px 22px rgba(36,37,31,.12);
    }
    body[data-ui-style="encrypted-workspace"] .control-row {
      gap:8px;
    }
    body[data-ui-style="encrypted-workspace"] .control-row input {
      border-right:1px solid var(--line);
    }
    body[data-ui-style="encrypted-workspace"] .source-drop {
      display:grid;
      place-items:center;
      min-height:132px;
      padding:18px;
      border-style:dashed;
      color:#27313a;
      text-align:center;
      background:#f7f9fc;
    }
    body[data-ui-style="encrypted-workspace"] .source-drop.is-over {
      border-color:#d5a91a;
      background:#fff3bf;
    }
    body[data-ui-style="encrypted-workspace"] .source-drop strong {
      display:block;
      margin-bottom:8px;
      font-size:15px;
    }
    body[data-ui-style="encrypted-workspace"] .source-drop span {
      display:block;
      color:var(--muted);
      font-size:13px;
      line-height:1.45;
    }
    body[data-ui-style="encrypted-workspace"] .source-list {
      display:grid;
      gap:8px;
      margin:0;
      padding:0;
      list-style:none;
    }
    body[data-ui-style="encrypted-workspace"] .source-list li {
      min-width:0;
      border:1px solid var(--line);
      border-radius:8px;
      padding:10px 12px;
      background:#f7f9fc;
      color:#27313a;
      font-size:13px;
    }
    body[data-ui-style="encrypted-workspace"] .source-item {
      display:grid;
      grid-template-columns:minmax(0,1fr) 30px;
      gap:8px;
      align-items:center;
    }
    body[data-ui-style="encrypted-workspace"] .source-name {
      min-width:0;
      overflow:hidden;
      text-overflow:ellipsis;
      white-space:nowrap;
    }
    body[data-ui-style="encrypted-workspace"] .source-remove {
      width:30px;
      min-height:30px;
      border-radius:8px;
      padding:0;
      color:#24251f;
      background:#fff;
      border-color:var(--line);
      font-size:16px;
      line-height:1;
    }
    body[data-ui-style="encrypted-workspace"] .source-upload {
      margin-top:14px;
      min-height:38px;
      width:100%;
    }
    body[data-ui-style="encrypted-workspace"] .visually-hidden {
      position:absolute;
      width:1px;
      height:1px;
      overflow:hidden;
      clip:rect(0 0 0 0);
      white-space:nowrap;
      clip-path:inset(50%);
    }
    body[data-ui-style="encrypted-workspace"] .chat-column {
      display:grid;
      grid-template-rows:minmax(190px,var(--chat-feed-height)) 10px auto minmax(0,1fr);
      border-right:0;
      background:var(--bg);
    }
    body[data-ui-style="encrypted-workspace"] .feed,
    body[data-ui-style="encrypted-workspace"] .composer-block {
      border:1px solid var(--line);
      border-radius:8px;
      background:#fff;
    }
    body[data-ui-style="encrypted-workspace"] .feed {
      padding:16px;
      overflow:auto;
    }
    body[data-ui-style="encrypted-workspace"] .composer-block {
      padding:16px;
    }
    body[data-ui-style="encrypted-workspace"] .bubble {
      border:1px solid var(--line);
      border-radius:14px;
      background:#fff;
      box-shadow:none;
    }
    body[data-ui-style="encrypted-workspace"] .user {
      color:#1f211d;
      background:var(--accent);
      border-color:#e0ba40;
    }
    body[data-ui-style="encrypted-workspace"] .quick-actions {
      grid-template-columns:1fr 1fr 1fr;
      gap:8px;
    }
    body[data-ui-style="encrypted-workspace"] .quick-actions button,
    body[data-ui-style="encrypted-workspace"] .quick-actions button:nth-child(2n) {
      border:1px solid var(--line);
    }
    body[data-ui-style="encrypted-workspace"] .quick-actions button:first-child {
      color:#1f211d;
      background:var(--accent);
      border-color:#e0ba40;
    }
    body[data-ui-style="encrypted-workspace"] .column-resizer,
    body[data-ui-style="encrypted-workspace"] .chat-row-resizer {
      background:var(--bg);
      border:0;
    }
    body[data-ui-style="encrypted-workspace"] .column-resizer::after,
    body[data-ui-style="encrypted-workspace"] .chat-row-resizer::after {
      background:#c9d0dc;
    }
    body[data-ui-style="encrypted-workspace"] .workspace-stage {
      overflow-y:auto;
      overflow-x:hidden;
      padding:22px;
      background:var(--bg);
    }
    body[data-ui-style="encrypted-workspace"] .workspace-topline {
      display:grid;
      grid-template-columns:minmax(0,1fr) auto;
      gap:12px;
      align-items:center;
      margin-bottom:20px;
    }
    body[data-ui-style="encrypted-workspace"] .workspace-search {
      display:grid;
      grid-template-columns:auto minmax(0,1fr);
      gap:10px;
      align-items:center;
      min-height:44px;
      border:1px solid var(--line);
      border-radius:999px;
      padding:0 16px;
      background:#fff;
    }
    body[data-ui-style="encrypted-workspace"] .workspace-search input {
      border:0;
      padding:0;
      background:transparent;
    }
    body[data-ui-style="encrypted-workspace"] #uploadAction {
      min-width:118px;
      color:#1f211d;
      background:var(--accent);
      border-color:#e0ba40;
      border-radius:999px;
    }
    body[data-ui-style="encrypted-workspace"] .workspace-hero {
      margin-bottom:18px;
    }
    body[data-ui-style="encrypted-workspace"] .workspace-title {
      margin:8px 0 0;
      max-width:100%;
      overflow-wrap:normal;
      white-space:nowrap;
      font-size:clamp(46px,5vw,76px);
      line-height:.78;
      letter-spacing:-.065em;
      font-weight:900;
    }
    body[data-ui-style="encrypted-workspace"] .workspace-cards {
      display:grid;
      grid-template-columns:minmax(0,1fr) minmax(220px,.78fr);
      gap:14px;
      margin-bottom:14px;
    }
    body[data-ui-style="encrypted-workspace"] .pinned-card,
    body[data-ui-style="encrypted-workspace"] .security-card {
      min-height:146px;
      border-radius:18px;
      padding:20px;
      display:flex;
      flex-direction:column;
      justify-content:space-between;
    }
    body[data-ui-style="encrypted-workspace"] .pinned-card {
      background:var(--accent);
      color:#1f211d;
    }
    body[data-ui-style="encrypted-workspace"] .security-card {
      background:#24251f;
      color:#fff;
    }
    body[data-ui-style="encrypted-workspace"] .security-card .card-kicker {
      color:#c9c1af;
    }
    body[data-ui-style="encrypted-workspace"] .workspace-cards strong {
      font-size:20px;
      line-height:1.15;
    }
    body[data-ui-style="encrypted-workspace"] .file-grid {
      display:grid;
      grid-template-columns:repeat(4,minmax(0,1fr));
      gap:10px;
      margin-bottom:18px;
    }
    body[data-ui-style="encrypted-workspace"] .file-card {
      min-height:120px;
      border:1px solid var(--line);
      border-radius:14px;
      background:#fff;
      padding:14px;
      display:flex;
      flex-direction:column;
      justify-content:space-between;
    }
    body[data-ui-style="encrypted-workspace"] .file-icon {
      width:34px;
      height:42px;
      border:2px solid #24251f;
      border-radius:5px 10px 5px 5px;
      background:#fff;
      position:relative;
    }
    body[data-ui-style="encrypted-workspace"] .file-icon::after {
      content:"";
      position:absolute;
      right:-2px;
      top:-2px;
      width:13px;
      height:13px;
      border-left:2px solid #24251f;
      border-bottom:2px solid #24251f;
      background:var(--soft);
      border-radius:0 8px 0 3px;
    }
    body[data-ui-style="encrypted-workspace"] .result-head,
    body[data-ui-style="encrypted-workspace"] .page-head {
      margin-bottom:14px;
      padding:0;
    }
    body[data-ui-style="encrypted-workspace"] .page-head {
      display:grid;
      grid-template-columns:minmax(0,1fr) auto;
      align-items:stretch;
    }
    body[data-ui-style="encrypted-workspace"] .page-head > div,
    body[data-ui-style="encrypted-workspace"] .result-head {
      padding:16px;
    }
    body[data-ui-style="encrypted-workspace"] .page-head h2 {
      margin:0;
      font-size:24px;
      letter-spacing:-.02em;
      text-transform:none;
    }
    body[data-ui-style="encrypted-workspace"] .page-head p {
      color:var(--muted);
      font-family:var(--sans);
      font-size:13px;
      letter-spacing:0;
      text-transform:none;
    }
    body[data-ui-style="encrypted-workspace"] .page-view {
      min-height:0;
    }
    body[data-ui-style="encrypted-workspace"] .metrics {
      gap:10px;
      grid-template-columns:repeat(2,minmax(0,1fr));
    }
    body[data-ui-style="encrypted-workspace"] .metric {
      min-height:106px;
      padding:16px;
    }
    body[data-ui-style="encrypted-workspace"] .metric strong {
      margin-bottom:10px;
      font-size:32px;
      font-weight:900;
    }
    body[data-ui-style="encrypted-workspace"] .metric span {
      color:var(--muted);
      font-family:var(--sans);
      font-size:13px;
      letter-spacing:0;
      text-transform:none;
    }
    body[data-ui-style="encrypted-workspace"] .workflow-actions {
      display:flex;
      flex-wrap:wrap;
      gap:8px;
      border:0;
      margin-bottom:12px;
    }
    body[data-ui-style="encrypted-workspace"] .workflow-actions button {
      border:1px solid var(--line);
    }
    body[data-ui-style="encrypted-workspace"] .risk-section,
    body[data-ui-style="encrypted-workspace"] .target-group,
    body[data-ui-style="encrypted-workspace"] .move-row,
    body[data-ui-style="encrypted-workspace"] .history-item,
    body[data-ui-style="encrypted-workspace"] .history-folder {
      border-color:var(--line);
    }
    body[data-ui-style="encrypted-workspace"] .risk-section > summary,
    body[data-ui-style="encrypted-workspace"] .target-group > summary {
      font-family:var(--sans);
      font-size:14px;
      letter-spacing:0;
      text-transform:none;
    }
    body[data-ui-style="encrypted-workspace"] .history-layout,
    body[data-ui-style="encrypted-workspace"] .settings-grid {
      gap:14px;
      grid-template-columns:minmax(0,1fr);
    }
    body[data-ui-style="encrypted-workspace"] .target-summary {
      border-color:var(--line);
      background:#fff;
    }
    body[data-ui-style="encrypted-workspace"] .layout-dragging {
      user-select:none;
      cursor:col-resize;
    }
    @keyframes spin { to { transform:rotate(360deg); } }
    @keyframes progressSlide {
      0% { transform:translateX(-110%); }
      55% { transform:translateX(120%); }
      100% { transform:translateX(240%); }
    }
    @media (max-width: 1120px) {
      header { grid-template-columns:1fr; }
      .brand, nav, #status { border-right:0; border-bottom:var(--grid-line) solid var(--line); }
      nav { grid-template-columns:repeat(6,minmax(0,1fr)); }
      main { grid-template-columns:1fr; }
      .notebook-layout { grid-template-columns:var(--source-width) 8px minmax(380px,1fr) 8px var(--results-width); }
      .chat { min-height:620px; border-right:0; }
      .hero-panel, .history-layout, .settings-grid { grid-template-columns:1fr; }
      .hero-copy, .history-layout > .panel:first-child, .settings-grid > .panel:first-child { border-right:0; }
      .hero-copy { border-bottom:var(--grid-line) solid var(--line); }
      .capability-strip, .metrics { grid-template-columns:repeat(2,minmax(0,1fr)); }
      .workflow-actions { grid-template-columns:repeat(3,minmax(0,1fr)); }
    }
    @media (max-width: 640px) {
      nav { grid-template-columns:1fr; }
      nav button { border-right:0; border-bottom:var(--grid-line) solid var(--line); }
      .capability-strip, .metrics, .quick-actions, .workflow-actions { grid-template-columns:1fr; }
      .metric { border-right:0; }
      .control-row { grid-template-columns:1fr; }
      .control-row input { border-right:var(--grid-line) solid var(--line); border-bottom:0; }
      .move-row { grid-template-columns:1fr; }
      .move-reason { grid-column:auto; }
      .hero-title { font-size:42px; }
    }
  </style>
</head>
<body data-ui-style="encrypted-workspace">
  <main class="encrypted-shell">
    <aside class="app-rail" aria-label="主导航">
      <div class="rail-orb" title="SafeFile Agent"><img src="/assets/safefile-logo.svg" alt="" /></div>
      <nav data-testid="site-nav" aria-label="主导航">
        <button type="button" class="active" data-page="workbench" data-icon="⌂" data-i18n="navWorkbench" title="工作台">工作台</button>
        <button type="button" data-page="plan" data-icon="▦" data-i18n="navPlan" title="整理计划">整理计划</button>
        <button type="button" data-page="history" data-icon="◷" data-i18n="navHistory" title="历史">历史</button>
        <button type="button" data-page="settings" data-icon="⚙" data-i18n="navSettings" title="设置">设置</button>
        <button type="button" data-page="help" data-icon="?" data-i18n="navHelp" title="帮助">帮助</button>
      </nav>
      <div class="rail-spacer"></div>
      <button type="button" id="languageToggle" class="secondary" data-lang-icon="EN" title="中英文切换">EN</button>
      <div id="status">待命</div>
    </aside>
    <div class="workspace-canvas notebook-layout">
    <aside class="source-library vault-panel" data-testid="source-library" aria-label="素材库">
      <div class="vault-brand">
        <div class="vault-logo">SafeFile</div>
        <div class="vault-kicker">ENCRYPTED WORKSPACE</div>
      </div>
      <div class="source-head">
        <h2 data-i18n="sourceTitle">素材库</h2>
        <p data-i18n="sourceIntro">拖拽文件夹、PDF、PPT 或 PPTX 到这里，也可以直接输入要整理的目标目录。</p>
      </div>
      <div class="source-card">
        <label for="rootPath" data-i18n="rootLabel">目标目录</label>
        <div class="control-row"><input id="rootPath" data-testid="root-path" placeholder="例如 D:\...\demo_messy" /><button id="useDemo" class="secondary" data-i18n="useDemoButton">填入 demo</button></div>
      </div>
      <div id="sourceDropZone" class="source-drop" role="button" tabindex="0" aria-label="拖拽素材到素材库">
        <div>
          <strong data-i18n="dropTitle">拖拽文件夹、PDF、PPT 或 PPTX</strong>
          <span data-i18n="dropHint">浏览器通常不会暴露真实文件夹路径；实际扫描请以上方目录输入为准。</span>
          <button id="sourceUploadBtn" class="secondary source-upload" type="button" data-i18n="sourceUploadButton">选择文件</button>
          <input id="sourceFileInput" class="visually-hidden" type="file" multiple />
        </div>
      </div>
      <div class="source-card">
        <div class="module-label" data-i18n="sourceListLabel">已添加素材</div>
        <ul id="sourceList" class="source-list"><li class="empty-source" data-i18n="emptySource">还没有添加素材</li></ul>
      </div>
    </aside>
    <div class="column-resizer" data-resizer="source" role="separator" aria-label="调整素材库宽度" aria-orientation="vertical" tabindex="0"></div>
    <section class="chat chat-column" data-testid="chat-column" aria-label="对话区">
      <div id="chatFeed" class="feed" data-testid="chat-feed" aria-live="polite"></div>
      <div id="chatResizeHandle" class="chat-row-resizer" role="separator" aria-label="调整对话输入区高度" aria-orientation="horizontal" tabindex="0"></div>
      <div class="composer-block">
        <div class="button-row-label" data-i18n="chatLabel">LLM 意图对话</div>
        <textarea id="message" placeholder="例如：只整理后缀为 DOCX 的文件；或新建文件夹存放有关人工智能模型的内容" data-i18n-placeholder="chatPlaceholder"></textarea>
        <div id="operationProgress" class="operation-progress hidden" role="status" aria-live="polite">
          <div class="progress-line"><strong id="operationProgressTitle">处理中</strong><span id="operationProgressHint">请稍等</span></div>
          <div class="progress-bar" aria-hidden="true"></div>
        </div>
        <div class="quick-actions">
          <button id="chatSend" data-i18n="sendButton">发送</button><button id="analyzeBtn" class="secondary" data-i18n="scanButton">扫描</button>
          <button id="planBtn" class="secondary" data-i18n="planButton">生成方案</button>
        </div>
      </div>
    </section>
    <div class="column-resizer" data-resizer="results" role="separator" aria-label="调整结果栏宽度" aria-orientation="vertical" tabindex="0"></div>
    <section class="workspace results-column workspace-stage" data-testid="results-column" aria-label="整理结果和历史">
      <div class="workspace-topline">
        <label class="workspace-search" for="workspaceSearch"><span>Search</span><input id="workspaceSearch" placeholder="搜索计划、文件夹或历史记录" /></label>
        <button id="uploadAction" type="button">Upload</button>
      </div>
      <div class="workspace-hero">
        <div class="workspace-crumbs">Local / SafeFile / Agent</div>
        <h2 class="workspace-title">WORKSPACE</h2>
      </div>
      <div class="workspace-cards">
        <div class="pinned-card">
          <div class="card-kicker">Pinned</div>
          <strong>先对话，再生成整理计划</strong>
          <span>确认执行、回滚和深度扫描会在方案生成后出现。</span>
        </div>
        <div class="security-card">
          <div class="card-kicker">Security</div>
          <strong>本地预览优先</strong>
          <span>风险文件进入复核，不会自动删除。</span>
        </div>
      </div>
      <div class="file-grid" aria-label="工作区文件类型概览">
        <div class="file-card"><div class="file-icon" aria-hidden="true"></div><strong>DOCX</strong><small>文档内容</small></div>
        <div class="file-card"><div class="file-icon" aria-hidden="true"></div><strong>PDF</strong><small>扫描材料</small></div>
        <div class="file-card"><div class="file-icon" aria-hidden="true"></div><strong>IMG</strong><small>图片素材</small></div>
        <div class="file-card"><div class="file-icon" aria-hidden="true"></div><strong>REVIEW</strong><small>待复核项</small></div>
      </div>
      <div class="result-head"><h2 data-i18n="resultTitle">整理结果</h2><p data-i18n="resultIntro">生成方案、确认执行、回滚和历史记录都会在这里查看。</p></div>
      <section id="page-workbench" class="page-view active">
        <div class="page-head"><div><h2 data-i18n="workbenchTitle">文件整理工作台</h2><p data-i18n="workbenchHint">先在中间对话，扫描或生成方案后，这里会显示整理结果。</p></div></div>
        <div id="metricsPanel" class="metrics hidden">
          <div class="metric"><strong id="totalFiles">0</strong><span data-i18n="metricFiles">文件数量</span></div>
          <div class="metric"><strong id="totalMoves">0</strong><span data-i18n="metricSuggestions">整理建议</span></div>
          <div class="metric"><strong id="reviewMoves">0</strong><span data-i18n="metricReview">需要复核</span></div>
          <div class="metric"><strong id="lastRun">-</strong><span data-i18n="metricRun">最近 run id</span></div>
        </div>
      </section>
      <section id="page-plan" class="page-view">
        <div class="page-head"><div><h2 data-i18n="planTitle">整理计划</h2><p data-i18n="planHint">REVIEW FIRST // SAFE GROUPS // TARGET FOLDERS</p></div></div>
        <div id="workflowActions" class="workflow-actions hidden">
          <button id="dryRunBtn" class="secondary" data-i18n="dryRunButton">安全预览</button><button id="applyBtn" data-i18n="applyButton">确认执行</button><button id="undoBtn" class="warning" data-i18n="undoButton">回滚最近执行</button><button id="historyBtn" class="secondary" data-i18n="refreshHistoryButton">刷新历史</button><button id="deepScanBtn" class="secondary" data-i18n="deepScanButton">深度扫描</button><button id="deepScanStatusBtn" class="secondary" data-i18n="scanStatusButton">查看进度</button><button id="learnBtn" class="secondary" data-i18n="learnButton">学习偏好</button>
        </div>
        <div class="table-wrap" data-testid="plan-table">
          <div id="planGroups" data-testid="plan-groups">
            <details class="risk-section safe" data-testid="risk-safe-group"><summary>安全建议：0 项</summary><div class="empty">生成方案后显示安全建议</div></details>
            <details class="risk-section review" data-testid="risk-review-group"><summary>需要复核：0 项</summary><div class="empty">生成方案后显示复核项</div></details>
          </div>
        </div>
      </section>
      <section id="page-history" class="page-view" data-testid="history-panel">
        <div class="page-head"><div><h2 data-i18n="historyTitle">执行历史</h2><p data-i18n="historyHint">RUN LOGS // TARGETS // REPORT PATHS</p></div><button id="historyPageBtn" class="secondary" data-i18n="refreshHistoryButton">刷新历史</button></div>
        <div class="history-layout">
          <div class="panel"><div id="historyList" class="history-list"><div class="empty">暂无执行记录</div></div></div>
          <aside class="panel"><strong data-i18n="historyNotesTitle">历史说明</strong><ul><li data-i18n="historyNotePreview">安全预览不会写入历史。</li><li data-i18n="historyNoteApply">确认执行会生成可回滚日志。</li><li data-i18n="historyNoteReports">报告路径会在记录中显示。</li></ul></aside>
        </div>
      </section>
      <section id="page-settings" class="page-view" data-testid="settings-panel">
        <div class="page-head"><div><h2 data-i18n="settingsTitle">设置</h2><p data-i18n="settingsHint">VIEW FILTERS // OCR // LLM ROUTING</p></div></div>
        <div class="settings-grid">
          <div class="panel">
            <strong data-i18n="viewSettingsTitle">视图设置</strong>
            <label class="setting-row"><input id="reviewOnlyToggle" type="checkbox" /> 只看 review 项</label>
            <label class="setting-row"><input id="expandSafeToggle" type="checkbox" /> 默认展开 safe 分组</label>
            <label class="setting-row"><input id="reasonToggle" type="checkbox" checked /> 显示整理理由</label>
            <label class="setting-row"><input id="ocrToggle" type="checkbox" /> 启用图片 OCR</label>
          </div>
          <div class="panel">
            <strong data-i18n="modelConfigTitle">模型配置</strong>
            <div class="model-config">
              <input id="llmBaseUrl" placeholder="API 地址" value="http://218.28.9.108:50053/v1" />
              <select id="llmModel"><option value="xfusion/DeepSeek-V4-Flash">xfusion/DeepSeek-V4-Flash</option><option value="kimi-k2.6">kimi-k2.6</option><option value="glm-5.1">glm-5.1</option><option value="qwen3.6-plus">qwen3.6-plus</option><option value="qwen3.6-max-preview">qwen3.6-max-preview</option><option value="deepseek-v4-pro">deepseek-v4-pro</option><option value="MiniMax/MiniMax-M2.7">MiniMax/MiniMax-M2.7</option></select>
              <input id="llmApiKey" type="password" placeholder="API Key，保存后不回显" />
              <button id="saveLlmBtn" class="secondary">保存配置</button>
              <button id="testLlmBtn" class="secondary">测试连接</button>
            </div>
          </div>
        </div>
      </section>
      <section id="page-help" class="page-view" data-testid="help-panel">
        <div class="page-head"><div><h2>帮助</h2><p>SAFETY CONTRACT // LOCAL FIRST</p></div></div>
        <div class="panel"><ul><li>扫描与生成方案只读，不移动文件。</li><li>确认执行后才创建目录和移动文件。</li><li>重复文件和风险文件只进入 review，不会删除。</li><li>每次确认执行都会写入可回滚日志和报告。</li></ul></div>
      </section>
    </section>
    </div>
  </main>
  <div id="planDetailDialog" class="plan-dialog-backdrop hidden" role="dialog" aria-modal="true" aria-labelledby="planDetailTitle">
    <div class="plan-dialog">
      <div class="plan-dialog-head"><h3 id="planDetailTitle">整理详情</h3><button id="closePlanDetail" class="secondary" type="button">关闭</button></div>
      <div id="planDetailBody" class="plan-dialog-body"></div>
    </div>
  </div>
  <script>
    const state = { analysis: null, plan: null, planDetailGroups: [], lastRunId: "", deepScanJobId: "", reviewOnly: false, expandSafe: false, showReasons: true, ocr: false, lang: "zh" };
    const $ = (id) => document.getElementById(id);
    const pageNames = ["workbench", "plan", "history", "settings", "help"];
    const i18n = {
      zh: {
        navWorkbench: "工作台", navPlan: "整理计划", navHistory: "历史", navSettings: "设置", navHelp: "帮助",
        sourceTitle: "素材库", sourceIntro: "拖拽文件夹、PDF、PPT 或 PPTX 到这里，也可以直接输入要整理的目标目录。", rootLabel: "目标目录", useDemoButton: "填入 demo", dropTitle: "拖拽文件夹、PDF、PPT 或 PPTX", dropHint: "浏览器通常不会暴露真实文件夹路径；实际扫描请以上方目录输入为准。", sourceUploadButton: "选择文件", sourceRemoveButton: "删除", sourceListLabel: "已添加素材", emptySource: "还没有添加素材", sourceAddedFiles: "素材库已添加 {count} 个文件。扫描仍以上方目标目录为准。", sourceAddedItems: "素材库已添加 {count} 个条目。扫描仍以上方目标目录为准。", sourceNoFileSelected: "没有选择文件。", sourceNoReadable: "没有读取到可添加的素材。",
        chatLabel: "LLM 意图对话", chatPlaceholder: "例如：帮我看看有多少 DOCX 文档；只整理后缀为 DOCX 的文件；或新建文件夹存放有关人工智能模型的内容", sendButton: "发送", scanButton: "扫描", planButton: "生成方案",
        resultTitle: "整理结果", resultIntro: "生成方案、确认执行、回滚和历史记录都会在这里查看。", workbenchTitle: "文件整理工作台", workbenchHint: "先在中间对话，扫描或生成方案后，这里会显示整理结果。", metricFiles: "文件数量", metricSuggestions: "整理建议", metricReview: "需要复核", metricRun: "最近 run id",
        planTitle: "整理计划", planHint: "REVIEW FIRST // SAFE GROUPS // TARGET FOLDERS", dryRunButton: "安全预览", applyButton: "确认执行", undoButton: "回滚最近执行", refreshHistoryButton: "刷新历史", deepScanButton: "深度扫描", scanStatusButton: "查看进度", learnButton: "学习偏好",
        historyTitle: "执行历史", historyHint: "RUN LOGS // TARGETS // REPORT PATHS", historyNotesTitle: "历史说明", historyNotePreview: "安全预览不会写入历史。", historyNoteApply: "确认执行会生成可回滚日志。", historyNoteReports: "报告路径会在记录中显示。",
        settingsTitle: "设置", settingsHint: "VIEW FILTERS // OCR // LLM ROUTING", viewSettingsTitle: "视图设置", modelConfigTitle: "模型配置",
        safe: "安全建议", review: "需要复核", emptySafe: "没有安全建议", emptyReview: "没有复核项", needsConfirm: "需要确认", safeAdvice: "安全建议", detail: "查看详情", ready: "待命"
      },
      en: {
        navWorkbench: "Workbench", navPlan: "Plan", navHistory: "History", navSettings: "Settings", navHelp: "Help",
        sourceTitle: "Source Library", sourceIntro: "Drop folders, PDFs, PPT, or PPTX here, or enter the target directory to organize.", rootLabel: "Target Directory", useDemoButton: "Use demo", dropTitle: "Drop folders, PDFs, PPT, or PPTX", dropHint: "Browsers usually hide real folder paths; scanning uses the directory field above.", sourceUploadButton: "Choose files", sourceRemoveButton: "Remove", sourceListLabel: "Added Sources", emptySource: "No sources added yet", sourceAddedFiles: "Added {count} files to the source library. Scanning still uses the target directory above.", sourceAddedItems: "Added {count} items to the source library. Scanning still uses the target directory above.", sourceNoFileSelected: "No files selected.", sourceNoReadable: "No readable sources were found.",
        chatLabel: "LLM Intent Chat", chatPlaceholder: "Example: how many DOCX files are there, organize only .docx files, or create a folder for AI model notes", sendButton: "Send", scanButton: "Scan", planButton: "Generate Plan",
        resultTitle: "Results", resultIntro: "Plans, confirmed runs, undo, and history appear here.", workbenchTitle: "File Workbench", workbenchHint: "Chat in the middle. After scanning or planning, results appear here.", metricFiles: "Files", metricSuggestions: "Suggestions", metricReview: "Review Needed", metricRun: "Latest run id",
        planTitle: "Plan", planHint: "REVIEW FIRST // SAFE GROUPS // TARGET FOLDERS", dryRunButton: "Safe Preview", applyButton: "Apply", undoButton: "Undo Latest", refreshHistoryButton: "Refresh History", deepScanButton: "Deep Scan", scanStatusButton: "Check Progress", learnButton: "Learn Preference",
        historyTitle: "History", historyHint: "RUN LOGS // TARGETS // REPORT PATHS", historyNotesTitle: "History Notes", historyNotePreview: "Safe preview does not write history.", historyNoteApply: "Confirmed apply creates an undo log.", historyNoteReports: "Report paths appear in each record.",
        settingsTitle: "Settings", settingsHint: "VIEW FILTERS // OCR // LLM ROUTING", viewSettingsTitle: "View Settings", modelConfigTitle: "Model Config",
        safe: "Safe", review: "Review", emptySafe: "No safe suggestions", emptyReview: "No review items", needsConfirm: "Needs review", safeAdvice: "Safe suggestion", detail: "Details", ready: "Ready"
      }
    };
    function t(key) { return (i18n[state.lang] && i18n[state.lang][key]) || i18n.zh[key] || key; }
    function tf(key, values) { return t(key).replace(/\{(\w+)\}/g, (_, name) => values[name] ?? ""); }
    function riskLabel(risk) { return risk === "safe" ? t("safe") : t("review"); }
    function setStatus(text) { $("status").textContent = text; $("status").title = text; }
    function applyLanguage() {
      document.documentElement.lang = state.lang === "zh" ? "zh-CN" : "en";
      document.querySelectorAll("[data-i18n]").forEach(node => { node.textContent = t(node.dataset.i18n); });
      document.querySelectorAll("[data-i18n-placeholder]").forEach(node => { node.placeholder = t(node.dataset.i18nPlaceholder); });
      $("languageToggle").textContent = state.lang === "zh" ? "EN" : "中";
      $("languageToggle").dataset.langIcon = state.lang === "zh" ? "EN" : "中";
      if (!$("status").textContent || $("status").textContent === i18n.zh.ready || $("status").textContent === i18n.en.ready) setStatus(t("ready"));
      if (window.renderSourceLibrary) window.renderSourceLibrary();
      if (state.plan) renderPlan(state.plan);
    }
    function showPage(name) { for (const page of pageNames) $("page-" + page).classList.toggle("active", page === name); document.querySelectorAll("[data-page]").forEach(btn => btn.classList.toggle("active", btn.dataset.page === name)); setStatus(`已切换到：${document.querySelector(`[data-page="${name}"]`).textContent}`); }
    function revealWorkflow() { $("metricsPanel").classList.remove("hidden"); $("workflowActions").classList.remove("hidden"); }
    function addBubble(role, text) { const div = document.createElement("div"); div.className = `bubble ${role}`; div.textContent = text; $("chatFeed").appendChild(div); $("chatFeed").scrollTop = $("chatFeed").scrollHeight; }
    function setBusy(button, busy, label, hint) {
      $("operationProgress").classList.toggle("hidden", !busy);
      $("operationProgressTitle").textContent = label || "处理中";
      $("operationProgressHint").textContent = hint || "请稍等";
      document.querySelectorAll(".quick-actions button").forEach(item => { item.disabled = busy; });
      if (!button) return;
      if (busy) {
        button.dataset.idleText = button.textContent;
        button.classList.add("is-loading");
        button.textContent = label;
      } else {
        button.classList.remove("is-loading");
        if (button.dataset.idleText) button.textContent = button.dataset.idleText;
      }
    }
    async function withLoading(button, label, hint, work) {
      setBusy(button, true, label, hint);
      try { return await work(); }
      finally { setBusy(button, false); }
    }
    function rootPayload(extra = {}) { const root = $("rootPath").value.trim(); if (!root) throw new Error("请先输入目标目录。"); return { root, ocr: state.ocr, ...extra }; }
    async function post(path, payload) {
      setStatus("处理中...");
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 20000);
      try {
        const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: controller.signal });
        const text = await res.text();
        let data; try { data = text ? JSON.parse(text) : {}; } catch (err) { throw new Error(text || `HTTP ${res.status}`); }
        if (!res.ok || !data.ok) throw new Error(data.error || data.reply || `HTTP ${res.status}`);
        setStatus("完成"); return data;
      } catch (err) {
        if (err.name === "AbortError") throw new Error("请求超时：目录可能过大，请先选择更小的子目录，或使用深度扫描。");
        throw err;
      } finally { clearTimeout(timeout); }
    }
    function renderAnalysis(analysis) { state.analysis = analysis; $("totalFiles").textContent = analysis.summary.total_files || 0; revealWorkflow(); }
    function escapeHtml(value) { return String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
    function renderPlan(plan) {
      state.plan = plan; revealWorkflow(); showPage("plan");
      state.planDetailGroups = [];
      const moves = state.reviewOnly ? (plan.moves || []).filter(m => m.risk_level !== "safe") : (plan.moves || []);
      $("totalMoves").textContent = moves.length; $("reviewMoves").textContent = moves.filter(m => m.risk_level !== "safe").length;
      const groups = $("planGroups"); groups.innerHTML = "";
      if (!moves.length) { groups.innerHTML = '<div class="empty">还没有整理方案</div>'; return; }
      for (const risk of ["review", "safe"]) {
        const riskMoves = moves.filter(move => (move.risk_level === "safe" ? "safe" : "review") === risk);
        const section = document.createElement("details"); section.className = `risk-section ${risk}`; section.dataset.testid = risk === "safe" ? "risk-safe-group" : "risk-review-group";
        if (risk === "safe" && state.expandSafe) section.open = true;
        section.innerHTML = `<summary>${riskLabel(risk)}：${riskMoves.length} 项</summary>`;
        if (!riskMoves.length) { section.insertAdjacentHTML("beforeend", `<div class="empty">${risk === "safe" ? t("emptySafe") : t("emptyReview")}</div>`); groups.appendChild(section); continue; }
        const byTarget = riskMoves.reduce((acc, move) => { const target = move.target_dir || "Review/Unsorted"; (acc[target] ||= []).push(move); return acc; }, {});
        for (const [target, items] of Object.entries(byTarget)) {
          const detailId = state.planDetailGroups.length;
          state.planDetailGroups.push({ risk, target, items });
          const summary = document.createElement("div");
          summary.className = "target-summary";
          summary.innerHTML = `<div><strong>${escapeHtml(target)}</strong><span>${items.length} 项 · ${risk === "review" ? t("needsConfirm") : t("safeAdvice")}</span></div><button type="button" class="secondary" data-plan-detail-id="${detailId}">${t("detail")}</button>`;
          section.appendChild(summary);
        }
        groups.appendChild(section);
      }
    }
    function moveRow(move, risk) { const row = document.createElement("div"); row.className = "move-row"; row.title = `${move.source} -> ${move.target_dir}`; row.innerHTML = `<div class="move-path">${escapeHtml(move.source)}</div><span class="pill ${risk}">${escapeHtml(riskLabel(risk))}</span><strong>${Math.round((move.confidence || 0) * 100)}%</strong>${state.showReasons ? `<div class="move-reason">${escapeHtml((move.reasons || []).join("；"))}</div>` : ""}`; return row; }
    function openPlanDetail(id) {
      const group = state.planDetailGroups[Number(id)];
      if (!group) return;
      $("planDetailTitle").textContent = `${group.target} · ${group.items.length} 项`;
      const body = $("planDetailBody"); body.innerHTML = "";
      const wrap = document.createElement("div");
      wrap.className = "table-wrap";
      for (const move of group.items) wrap.appendChild(moveRow(move, group.risk));
      body.appendChild(wrap);
      $("planDetailDialog").classList.remove("hidden");
    }
    function closePlanDetail() { $("planDetailDialog").classList.add("hidden"); }
    async function runAnalyze(button) { await withLoading(button, "扫描中", "正在读取目录和文件特征", async () => { const data = await post("/api/analyze", rootPayload()); renderAnalysis(data.analysis); addBubble("assistant", data.reply); showPage("workbench"); }); }
    async function runPlan(button) { await withLoading(button, "生成中", "正在分析分类、风险和目标目录", async () => { addBubble("assistant", "正在生成整理方案，请稍等。"); const data = await post("/api/plan", rootPayload()); renderPlan(data.plan); addBubble("assistant", data.reply); }); }
    async function runApply(confirm) { if (!state.plan) throw new Error("请先生成整理方案。"); const data = await post("/api/apply", rootPayload({ plan: state.plan, confirm })); if (data.result && data.result.run_id) { state.lastRunId = data.result.run_id; $("lastRun").textContent = state.lastRunId.slice(-8); await runHistory(false); } addBubble("assistant", data.reply); if (data.folders && data.folders.length) renderFolderResult(data.folders, confirm ? "本次整理目标文件夹" : "安全预览目标文件夹"); }
    async function runUndo() { if (!state.lastRunId) throw new Error("还没有可回滚的执行记录。"); const data = await post("/api/undo", rootPayload({ run_id: state.lastRunId })); addBubble("assistant", data.reply); }
    async function runLearn() { if (!state.plan) throw new Error("请先生成整理方案。"); const data = await post("/api/learn", rootPayload({ plan: state.plan })); addBubble("assistant", data.reply); }
    async function runHistory(announce = true) { const data = await post("/api/history", rootPayload()); renderHistory(data.runs || []); if (announce) addBubble("assistant", data.reply); showPage("history"); }
    async function startDeepScan() { const data = await post("/api/deep-scan/start", rootPayload({ max_files: 100000 })); state.deepScanJobId = data.job_id; revealWorkflow(); addBubble("assistant", data.reply); }
    async function checkDeepScan() { if (!state.deepScanJobId) throw new Error("还没有后台深度扫描任务。"); const data = await post("/api/deep-scan/status", { job_id: state.deepScanJobId }); if (data.job && data.job.analysis) renderAnalysis(data.job.analysis); addBubble("assistant", data.reply); }
    async function saveModelConfig() { const payload = { base_url: $("llmBaseUrl").value.trim(), model: $("llmModel").value, api_key: $("llmApiKey").value.trim(), enabled: true }; const data = await post("/api/llm/config", payload); $("llmApiKey").value = ""; addBubble("assistant", "模型配置已保存。"); }
    async function testModelConfig() { const payload = { base_url: $("llmBaseUrl").value.trim(), model: $("llmModel").value, api_key: $("llmApiKey").value.trim(), enabled: true }; const data = await post("/api/llm/test", payload); addBubble("assistant", data.reply); }
    function renderHistory(runs) { const list = $("historyList"); if (!runs.length) { list.innerHTML = '<div class="empty">暂无执行记录</div>'; return; } list.innerHTML = ""; for (const run of runs) { const item = document.createElement("details"); item.className = "history-item"; item.open = true; const folders = run.folders || []; item.innerHTML = `<summary>${escapeHtml(run.run_id)} · ${escapeHtml(run.operation_count)} 项 · ${escapeHtml((run.statuses || []).join(", "))}</summary>${run.report_html ? `<div class="history-folder"><strong>执行报告</strong><span>${escapeHtml(run.report_html)}</span></div>` : ""}${folders.length ? folderListHtml(folders) : '<div class="empty">这次执行没有移动到新文件夹</div>'}`; list.appendChild(item); } }
    function renderFolderResult(folders, title) { const lines = folders.slice(0, 8).map(folder => `${folder.absolute_dir}（${folder.operation_count} 项）`).join("\n"); const extra = folders.length > 8 ? `\n另有 ${folders.length - 8} 个文件夹，可在历史页展开查看。` : ""; addBubble("assistant", `${title}：\n${lines}${extra}`); }
    function folderListHtml(folders) { return `<div class="history-folders">${folders.map(folder => `<div class="history-folder"><strong>${escapeHtml(folder.absolute_dir)}</strong><span>${escapeHtml(folder.operation_count)} 项${folder.files && folder.files.length ? " · 示例：" + escapeHtml(folder.files.join("、")) : ""}</span></div>`).join("")}</div>`; }
    async function runChat() { const message = $("message").value.trim(); if (!message) return; addBubble("user", message); $("message").value = ""; const data = await post("/api/chat", rootPayload({ message })); if (data.analysis) renderAnalysis(data.analysis); if (data.plan) renderPlan(data.plan); addBubble("assistant", data.reply); }
    function wire(id, fn) { $(id).addEventListener("click", async (event) => { try { await fn(event.currentTarget); } catch (err) { setStatus("出错"); addBubble("assistant", err.message); } }); }
    function initSourceLibrary() {
      const dropZone = $("sourceDropZone");
      const sourceList = $("sourceList");
      const uploadBtn = $("sourceUploadBtn");
      const fileInput = $("sourceFileInput");
      let sourceFiles = [];
      const renderSources = () => {
        sourceList.innerHTML = "";
        if (!sourceFiles.length) { sourceList.innerHTML = `<li class="empty-source">${t("emptySource")}</li>`; return; }
        for (const [index, file] of sourceFiles.slice(0, 12).entries()) {
          const item = document.createElement("li");
          item.className = "source-item";
          const name = file.webkitRelativePath || file.path || file.name || "未命名素材";
          const removeLabel = t("sourceRemoveButton");
          item.innerHTML = `<span class="source-name">${escapeHtml(name)}</span><button type="button" class="source-remove" aria-label="${escapeHtml(removeLabel)} ${escapeHtml(name)}" title="${escapeHtml(removeLabel)}" data-source-index="${index}">×</button>`;
          sourceList.appendChild(item);
        }
        if (sourceFiles.length > 12) {
          const more = document.createElement("li");
          more.textContent = `另有 ${sourceFiles.length - 12} 个素材`;
          sourceList.appendChild(more);
        }
      };
      const addSources = (files) => {
        const incoming = Array.from(files || []);
        if (!incoming.length) return 0;
        sourceFiles = sourceFiles.concat(incoming);
        renderSources();
        return incoming.length;
      };
      window.removeSourceItem = (index) => {
        sourceFiles.splice(Number(index), 1);
        renderSources();
      };
      window.renderSourceLibrary = renderSources;
      sourceList.addEventListener("click", (event) => {
        const button = event.target.closest("[data-source-index]");
        if (button) window.removeSourceItem(button.dataset.sourceIndex);
      });
      uploadBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        fileInput.click();
      });
      fileInput.addEventListener("change", () => {
        const added = addSources(fileInput.files);
        fileInput.value = "";
        addBubble("assistant", added ? tf("sourceAddedFiles", { count: added }) : t("sourceNoFileSelected"));
      });
      dropZone.addEventListener("dragover", (event) => { event.preventDefault(); dropZone.classList.add("is-over"); });
      dropZone.addEventListener("dragleave", () => dropZone.classList.remove("is-over"));
      dropZone.addEventListener("drop", (event) => {
        event.preventDefault();
        dropZone.classList.remove("is-over");
        const files = Array.from(event.dataTransfer.files || []);
        const added = addSources(files);
        const folderLike = files.find(file => file.webkitRelativePath || file.path);
        if (folderLike && (folderLike.path || folderLike.webkitRelativePath)) {
          const path = folderLike.path || folderLike.webkitRelativePath.split("/")[0];
          if (path && !path.includes("/")) $("rootPath").value = path;
        }
        addBubble("assistant", added ? tf("sourceAddedItems", { count: added }) : t("sourceNoReadable"));
      });
      renderSources();
    }
    function initPlanDetailDialog() {
      $("planGroups").addEventListener("click", (event) => {
        const button = event.target.closest("[data-plan-detail-id]");
        if (button) openPlanDetail(button.dataset.planDetailId);
      });
      $("closePlanDetail").addEventListener("click", closePlanDetail);
      $("planDetailDialog").addEventListener("click", (event) => { if (event.target.id === "planDetailDialog") closePlanDetail(); });
      document.addEventListener("keydown", (event) => { if (event.key === "Escape") closePlanDetail(); });
    }
    function initResizableColumns() {
      const layout = document.querySelector(".notebook-layout");
      const sourceHandle = document.querySelector('[data-resizer="source"]');
      const resultsHandle = document.querySelector('[data-resizer="results"]');
      const encrypted = document.body.dataset.uiStyle === "encrypted-workspace";
      const sourceKey = encrypted ? "safefile-encrypted-source-width" : "safefile-source-width";
      const resultsKey = encrypted ? "safefile-encrypted-results-width" : "safefile-results-width";
      const sourceSaved = localStorage.getItem(sourceKey);
      const resultsSaved = localStorage.getItem(resultsKey);
      if (sourceSaved) layout.style.setProperty("--source-width", sourceSaved);
      if (resultsSaved) layout.style.setProperty("--results-width", resultsSaved);
      const drag = (handle, onMove, onEnd) => {
        handle.addEventListener("pointerdown", (event) => {
          event.preventDefault();
          handle.setPointerCapture(event.pointerId);
          handle.classList.add("is-dragging");
          document.body.classList.add("layout-dragging");
          const move = (moveEvent) => onMove(moveEvent.clientX);
          const end = () => {
            handle.classList.remove("is-dragging");
            document.body.classList.remove("layout-dragging");
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", end);
            window.removeEventListener("pointercancel", end);
            try { handle.releasePointerCapture(event.pointerId); } catch (err) {}
            onEnd();
          };
          window.addEventListener("pointermove", move);
          window.addEventListener("pointerup", end);
          window.addEventListener("pointercancel", end);
        });
      };
      drag(sourceHandle, (clientX) => {
        const left = layout.getBoundingClientRect().left;
        const width = Math.max(240, Math.min(460, clientX - left));
        layout.style.setProperty("--source-width", `${width}px`);
      }, () => localStorage.setItem(sourceKey, getComputedStyle(layout).getPropertyValue("--source-width").trim()));
      drag(resultsHandle, (clientX) => {
        const right = layout.getBoundingClientRect().right;
        const width = Math.max(420, Math.min(720, right - clientX));
        layout.style.setProperty("--results-width", `${width}px`);
      }, () => localStorage.setItem(resultsKey, getComputedStyle(layout).getPropertyValue("--results-width").trim()));
    }
    function initResizableChat() {
      const layout = document.querySelector(".notebook-layout");
      const chat = document.querySelector("[data-testid='chat-column']");
      const handle = $("chatResizeHandle");
      const saved = localStorage.getItem("safefile-chat-feed-height");
      if (saved) layout.style.setProperty("--chat-feed-height", saved);
      handle.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        handle.setPointerCapture(event.pointerId);
        handle.classList.add("is-dragging");
        document.body.classList.add("layout-dragging");
        const move = (moveEvent) => {
          const rect = chat.getBoundingClientRect();
          const max = Math.max(220, rect.height - 260);
          const height = Math.max(180, Math.min(max, moveEvent.clientY - rect.top));
          layout.style.setProperty("--chat-feed-height", `${Math.round(height)}px`);
        };
        const end = () => {
          handle.classList.remove("is-dragging");
          document.body.classList.remove("layout-dragging");
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", end);
          window.removeEventListener("pointercancel", end);
          try { handle.releasePointerCapture(event.pointerId); } catch (err) {}
          localStorage.setItem("safefile-chat-feed-height", getComputedStyle(layout).getPropertyValue("--chat-feed-height").trim());
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", end);
        window.addEventListener("pointercancel", end);
      });
    }
    document.querySelectorAll("[data-page]").forEach(btn => btn.addEventListener("click", () => showPage(btn.dataset.page)));
    wire("chatSend", runChat); wire("analyzeBtn", runAnalyze); wire("planBtn", runPlan); wire("dryRunBtn", () => runApply(false)); wire("applyBtn", () => runApply(true)); wire("undoBtn", runUndo); wire("learnBtn", runLearn); wire("historyBtn", runHistory); wire("historyPageBtn", runHistory); wire("deepScanBtn", startDeepScan); wire("deepScanStatusBtn", checkDeepScan); wire("saveLlmBtn", saveModelConfig); wire("testLlmBtn", testModelConfig);
    $("languageToggle").addEventListener("click", () => { state.lang = state.lang === "zh" ? "en" : "zh"; applyLanguage(); });
    $("reviewOnlyToggle").addEventListener("change", (event) => { state.reviewOnly = event.target.checked; if (state.plan) renderPlan(state.plan); });
    $("expandSafeToggle").addEventListener("change", (event) => { state.expandSafe = event.target.checked; if (state.plan) renderPlan(state.plan); });
    $("reasonToggle").addEventListener("change", (event) => { state.showReasons = event.target.checked; if (state.plan) renderPlan(state.plan); });
    $("ocrToggle").addEventListener("change", (event) => { state.ocr = event.target.checked; });
    $("useDemo").addEventListener("click", () => { $("rootPath").value = "demo_messy"; addBubble("assistant", "已填入 demo_messy。你也可以改成任意真实目录。"); });
    $("uploadAction").addEventListener("click", () => { $("rootPath").focus(); addBubble("assistant", "请在素材库输入目标目录，或把文件拖到素材库区域。"); });
    initSourceLibrary();
    initPlanDetailDialog();
    initResizableColumns();
    initResizableChat();
    applyLanguage();
    addBubble("assistant", "输入一个目录，然后告诉我想扫描、生成整理方案、预览执行或查看历史。");
  </script>
</body>
</html>
"""


if __name__ == "__main__":
    raise SystemExit(main())

