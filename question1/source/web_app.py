from __future__ import annotations

import html
import json
import re
import time
from datetime import date, datetime, timedelta
from pathlib import Path
from urllib.parse import quote, urlparse
from zoneinfo import ZoneInfo

from fastapi import FastAPI, Form, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse

import bid_aggregator.scheduler as scheduler_runtime
from bid_aggregator.config import LLMConfigError, RECOMMENDED_MODELS, load_config, resolve_llm_api_key
from bid_aggregator.doctor import run_doctor
from bid_aggregator.intent_agent import IntentParseResult, parse_intent_with_agent
from bid_aggregator.llm import HackathonLLMClient
from bid_aggregator.models import QueryIntent, TenderRecord
from bid_aggregator.nlp import parse_query
from bid_aggregator.scheduler import remove_task_job, start_web_scheduler, stop_web_scheduler, upsert_task_job
from bid_aggregator.service import register_schedule, run_query
from bid_aggregator.storage import Storage
from main import _result_payload

app = FastAPI(title="招投标信息聚合工具")

NO_SCHEDULE_MESSAGE = "该问题没有定时频率或未来发送时间，请点击立即运行。"
SHANGHAI_TZ = ZoneInfo("Asia/Shanghai")
PARSE_CACHE_TTL_SECONDS = 15 * 60
_PARSE_CACHE: dict[str, tuple[float, IntentParseResult]] = {}


@app.on_event("startup")
def _startup_scheduler() -> None:
    try:
        start_web_scheduler("config.json")
    except LLMConfigError:
        # Keep Web UI available even when scheduler-side model config is incomplete.
        return


@app.on_event("shutdown")
def _shutdown_scheduler() -> None:
    stop_web_scheduler()


@app.get("/", response_class=HTMLResponse)
def index() -> str:
    files = _recent_files()
    tasks = _recent_tasks()
    return _page(files, tasks)


@app.post("/api/run")
def api_run(query: str = Form(...)) -> dict:
    try:
        cached_parse = _get_cached_parse(query)
        if cached_parse:
            result = _run_query_for_web(query, cached_parse.intent)
        else:
            result = run_query(query)
    except LLMConfigError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return _web_payload(result)


@app.post("/api/parse")
def api_parse(query: str = Form(...)) -> dict:
    config = load_config()
    parsed = parse_intent_with_agent(query, config)
    _set_cached_parse(query, parsed)
    return _intent_parse_payload(parsed)


@app.post("/api/schedule")
def api_schedule(query: str = Form(...)) -> dict:
    parsed = _get_cached_parse(query)
    if not parsed:
        parsed = parse_intent_with_agent(query, load_config())
        _set_cached_parse(query, parsed)
    intent = parsed.intent
    schedule_info = _schedule_info(intent)
    if not schedule_info["is_scheduled"]:
        raise HTTPException(status_code=400, detail=NO_SCHEDULE_MESSAGE)
    try:
        task_id = _register_schedule_for_web(query, intent)
    except LLMConfigError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except (RuntimeError, ValueError) as exc:
        if _looks_like_unscheduled_error(str(exc)):
            raise HTTPException(status_code=400, detail=NO_SCHEDULE_MESSAGE) from exc
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    task_id = _align_registered_schedule(task_id, intent, schedule_info)
    try:
        bound = upsert_task_job(task_id, config_path="config.json")
    except Exception as exc:  # pragma: no cover - depends on scheduler backend/runtime.
        raise HTTPException(status_code=400, detail=f"定时任务创建成功，但绑定调度器失败：{exc}") from exc
    next_run_time = _scheduler_next_run_time(task_id)
    message = "定时任务已创建，Web 调度器已绑定；将按增量生成 Word。"
    if not bound:
        message = "定时任务已创建。当前未启用内置调度器，请运行 python main.py worker 执行定时任务；将按增量生成 Word。"
    return {
        "task_id": task_id,
        "message": message,
        "scheduler_bound": bound,
        "next_run_time": next_run_time,
        "keyword": intent.keyword,
        "region": intent.region or "未限定",
        **schedule_info,
    }


@app.get("/api/tasks")
def api_tasks() -> dict:
    return {"tasks": _recent_tasks()}


@app.post("/api/schedule/cancel")
def api_schedule_cancel(task_id: str = Form(...)) -> dict:
    task_id = task_id.strip()
    if not task_id:
        raise HTTPException(status_code=400, detail="任务ID不能为空")
    config = load_config()
    storage = Storage(config.get("database", "data/state.db"))
    removed = storage.delete_task(task_id)
    if removed:
        remove_task_job(task_id)
    return {
        "task_id": task_id,
        "removed": removed,
        "message": "定时任务已取消。" if removed else "未找到对应任务，可能已被取消。",
    }


@app.get("/api/health")
def api_health(smoke: bool = False, source_smoke: bool = False) -> dict:
    if source_smoke:
        return run_doctor(smoke=smoke, source_smoke=True)
    return run_doctor(smoke=smoke)


@app.get("/api/config/environment")
def api_environment_config() -> dict:
    return _environment_config_payload(load_config())


@app.post("/api/config/environment")
def api_save_environment_config(
    base_url: str = Form(...),
    model: str = Form(""),
    api_key: str = Form(""),
    cookie: str = Form(""),
) -> dict:
    config = load_config()
    normalized_base_url = _normalize_base_url(base_url)
    normalized_model = model.strip() or str(config.get("llm", {}).get("model") or "kimi-k2.6")
    normalized_api_key = _normalize_api_key(api_key)
    normalized_cookie = _normalize_cookie(cookie) if cookie.strip() else None
    _write_local_environment_config(
        base_url=normalized_base_url,
        model=normalized_model,
        api_key=normalized_api_key,
        cookie=normalized_cookie,
    )
    return _environment_config_payload(load_config())


@app.post("/api/ask")
def api_ask(raw_text_dir: str = Form(...), question: str = Form(...)) -> dict:
    question = question.strip()
    if not question:
        raise HTTPException(status_code=400, detail="请输入要追问的问题")
    corpus_dir = _resolve_raw_text_dir(raw_text_dir)
    corpus_items = _load_corpus_items(corpus_dir)
    if not corpus_items:
        raise HTTPException(status_code=404, detail="原文语料目录为空")
    selected = _select_corpus_items(corpus_items, question)
    config = load_config()
    client = HackathonLLMClient.from_config(config)
    fallback = _fallback_corpus_answer(question, selected)
    if not client.enabled:
        return {**fallback, "llm_status": "disabled", "error": None}
    try:
        payload = client.json_chat(_ask_messages(question, selected), temperature=0.1)
        answer = str(payload.get("answer") or "").strip()
        if not answer:
            return {**fallback, "llm_status": "fallback", "error": "模型未返回 answer 字段"}
        return {
            "answer": answer,
            "citations": _citation_payload(selected),
            "missing_info": [str(item).strip() for item in payload.get("missing_info", []) if str(item).strip()],
            "llm_status": "used",
            "error": None,
        }
    except Exception as exc:  # pragma: no cover - external model/network varies.
        return {**fallback, "llm_status": "failed", "error": f"{type(exc).__name__}: {exc}"}


@app.post("/api/cookies/jianyu")
def api_save_jianyu_cookie(cookie: str = Form(...)) -> dict:
    normalized = _normalize_cookie(cookie)
    _write_local_cookie("jianyu360", normalized)
    return {"configured": True, "message": "剑鱼 Cookie 已保存到 config.local.json 与 config.json。"}


@app.post("/api/cookies/bidcenter")
def api_save_bidcenter_cookie(cookie: str = Form(...)) -> dict:
    normalized = _normalize_cookie(cookie)
    _write_local_cookie("bidcenter", normalized)
    return {"configured": True, "message": "采招网 Cookie 已保存到 config.local.json 与 config.json。"}


@app.get("/download/{filename}")
def download(filename: str) -> FileResponse:
    output = _resolve_output_file(filename)
    media_type = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    return FileResponse(output, media_type=media_type, filename=output.name)


def _query_cache_key(query: str) -> str:
    return re.sub(r"\s+", " ", query or "").strip()


def _get_cached_parse(query: str) -> IntentParseResult | None:
    key = _query_cache_key(query)
    cached = _PARSE_CACHE.get(key)
    if not cached:
        return None
    cached_at, parsed = cached
    if time.monotonic() - cached_at > PARSE_CACHE_TTL_SECONDS:
        _PARSE_CACHE.pop(key, None)
        return None
    return parsed


def _set_cached_parse(query: str, parsed: IntentParseResult) -> None:
    _PARSE_CACHE[_query_cache_key(query)] = (time.monotonic(), parsed)


def _intent_parse_payload(parsed: IntentParseResult) -> dict:
    intent = parsed.intent
    schedule_info = _schedule_info(intent)
    return {
        "keyword": intent.keyword,
        "region": intent.region or "未限定",
        "province": intent.province,
        "city": intent.city,
        "district": intent.district,
        "start_date": intent.start_date.isoformat(),
        "end_date": intent.end_date.isoformat(),
        "frequency": schedule_info["frequency"],
        "send_time": schedule_info["send_time"],
        "weekday": schedule_info["weekday"],
        "month_day": schedule_info["month_day"],
        "interval_minutes": schedule_info["interval_minutes"],
        "run_date": schedule_info["run_date"],
        "is_scheduled": schedule_info["is_scheduled"],
        "schedule_label": schedule_info["schedule_label"],
        "task_id": intent.task_id,
        "parse_source": parsed.parse_source,
        "model": parsed.model,
        "confidence": parsed.confidence,
        "elapsed_seconds": parsed.elapsed_seconds,
        "fallback_reason": parsed.fallback_reason,
        "warnings": parsed.warnings,
        "steps": [{"name": step.name, "status": step.status, "detail": step.detail} for step in parsed.steps],
    }


def _register_schedule_for_web(query: str, intent: QueryIntent) -> str:
    try:
        return register_schedule(query, intent=intent)
    except TypeError as exc:
        if "unexpected keyword" not in str(exc) and "positional" not in str(exc):
            raise
        return register_schedule(query)


def _run_query_for_web(query: str, intent: QueryIntent) -> object:
    try:
        return run_query(query, intent=intent)
    except TypeError as exc:
        if "unexpected keyword" not in str(exc) and "positional" not in str(exc):
            raise
        return run_query(query)


@app.post("/run", response_class=HTMLResponse)
def run(query: str = Form(...)) -> str:
    try:
        result = run_query(query)
    except LLMConfigError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    payload = _web_payload(result)
    return _result_page("执行完成", payload)


@app.post("/schedule", response_class=HTMLResponse)
def schedule(query: str = Form(...)) -> str:
    try:
        task_id = register_schedule(query)
    except LLMConfigError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    bound = upsert_task_job(task_id, config_path="config.json")
    message = "定时任务已创建，Web 调度器已绑定并按频率执行增量生成。"
    if not bound:
        message = "定时任务已创建。当前未启用内置调度器，请运行 python main.py worker 执行定时任务。"
    payload = {"task_id": task_id, "message": message}
    return _result_page("定时任务已创建", payload)


def _web_payload(result) -> dict:
    payload = _result_payload(result)
    output = Path(result.output_path)
    payload["download_url"] = f"/download/{quote(output.name)}"
    payload["file_size"] = output.stat().st_size if output.exists() else 0
    payload["file_name"] = output.name
    payload["is_empty_report"] = len(result.records) == 0
    raw_text_dir, raw_text_files = _ensure_raw_text_corpus(result)
    payload["raw_text_dir"] = str(raw_text_dir)
    payload["raw_text_files"] = raw_text_files
    payload["preview"] = [
        {
            "title": record.title,
            "publish_date": record.publish_date or "未识别",
            "source": record.source,
            "url": record.url,
            "deadline": record.deadline or "未识别",
            "risk": record.risk or "需人工确认截止时间",
            "summary": record.summary[:180] + ("..." if len(record.summary) > 180 else ""),
        }
        for record in result.records[:10]
    ]
    for source in payload["sources"]:
        if source.get("requires_login") and not source.get("authenticated"):
            source["status"] = "login-needed"
            source["status_label"] = "待配置"
            source["auth_note"] = "登录源：未配置 Cookie，可粘贴免费会员 Cookie"
        elif source["error"] and ("反爬" in source["error"] or "频繁访问" in source["error"]):
            source["status"] = "warning"
            source["status_label"] = "受限/降级"
        elif source["error"]:
            source["status"] = "failed"
            source["status_label"] = "失败"
        elif source["records"] == 0:
            source["status"] = "empty"
            source["status_label"] = "无匹配"
        else:
            source["status"] = "success"
            source["status_label"] = "成功"
        authority = source.get("authority_tier") or "公开源"
        if not source.get("requires_login"):
            source["auth_note"] = authority
        else:
            source.setdefault("auth_note", authority)
    payload["pipeline"] = _pipeline_payload(result, payload)
    return payload


def _pipeline_payload(result, payload: dict) -> list[dict[str, str]]:
    source_total = len(result.source_results)
    source_success = len([item for item in result.source_results if item.records and not item.error])
    source_failures = len([item for item in result.source_results if item.error])
    source_strategies = sorted(
        {item.search_strategy for item in result.source_results if getattr(item, "search_strategy", None)}
    )
    source_status = "warning" if source_failures else "done"
    if source_success == 0 and source_failures:
        source_status = "failed"

    agent = payload.get("agent") or {}
    if not agent.get("enabled"):
        agent_status = "warning"
        agent_detail = "模型审阅未执行：请检查本机 LLM 配置与 API Key。"
    elif agent.get("error"):
        agent_status = "warning"
        agent_detail = f"模型回退：{agent.get('error')}"
    else:
        agent_status = "done"
        agent_detail = agent.get("summary") or "模型完成摘要与风险复核。"

    trace_steps = _agent_step_map(getattr(result, "agent_trace", None))

    stages = [
        {
            "id": "intent",
            "name": "意图解析 Agent",
            "role": "拆解关键词、区域、时间范围和发送频率",
            "status": "done",
            "metric": payload["intent"]["keyword"] or "已解析",
            "detail": f"区域：{payload['intent'].get('region') or '未限定'}；时间：{payload['intent']['start_date']} 至 {payload['intent']['end_date']}",
        },
        {
            "id": "collect",
            "name": "多源检索 Agent",
            "role": "调度公开源与登录态来源，抓取列表和详情",
            "status": source_status,
            "metric": f"{source_success} 个来源",
            "detail": (
                f"共调度 {source_total} 个来源；失败 {source_failures} 个；"
                f"原始命中 {sum(len(item.records) for item in result.source_results)} 条。"
                + (f" 检索回退：{', '.join(source_strategies)}。" if source_strategies else "")
            ),
        },
        {
            "id": "clean",
            "name": "字段抽取 Agent",
            "role": "过滤无关公告、抽取核心字段、补充风险建议",
            "status": "done",
            "metric": f"{payload['records']} 条",
            "detail": f"原始命中 {payload.get('match_stats', {}).get('raw', 0)} 条；严格保留 {payload.get('match_stats', {}).get('strict', payload['records'])} 条；宽松兜底 {payload.get('match_stats', {}).get('fallback', 0)} 条。",
        },
        {
            "id": "review",
            "name": "质量复核 Agent",
            "role": "调用比赛模型复核字段完整性、事实一致性和来源质量",
            "status": agent_status,
            "metric": agent.get("model") or "规则摘要",
            "detail": agent_detail,
        },
        {
            "id": "report",
            "name": "Word 成稿 Agent",
            "role": "按正式报告模板生成可下载 Word",
            "status": "done",
            "metric": payload.get("file_name", "已生成"),
            "detail": f"文件大小 {payload.get('file_size', 0) / 1024:.1f} KB；耗时 {payload.get('elapsed_seconds')} 秒。",
        },
    ]
    _overlay_agent_trace(stages, trace_steps)
    return stages


def _agent_step_map(trace) -> dict[str, object]:
    if not trace:
        return {}
    return {step.name: step for step in getattr(trace, "steps", [])}


def _overlay_agent_trace(stages: list[dict[str, str]], trace_steps: dict[str, object]) -> None:
    if not trace_steps:
        return
    for stage in stages:
        step = trace_steps.get(stage["name"])
        if not step:
            continue
        stage["status"] = _agent_step_status(getattr(step, "status", ""))
        stage["metric"] = getattr(step, "status", "") or stage["metric"]
        stage["detail"] = getattr(step, "detail", "") or stage["detail"]


def _agent_step_status(status: str) -> str:
    if status == "完成":
        return "done"
    if status == "失败":
        return "failed"
    if status in {"跳过", "规则兜底"}:
        return "warning"
    return "warning" if status else "done"


def _ensure_raw_text_corpus(result) -> tuple[Path, int]:
    output = Path(result.output_path)
    raw_dir = output.with_name(f"{output.stem}_raw_txt")
    raw_dir.mkdir(parents=True, exist_ok=True)
    records = list(result.records)
    if not records:
        records = [record for source in result.source_results for record in source.records][:10]
    for index, record in enumerate(records, start=1):
        filename = f"{index:03d}_{_safe_text_filename(record.title)}.txt"
        (raw_dir / filename).write_text(_record_corpus_text(index, record), encoding="utf-8")
    return raw_dir, len(records)


def _record_corpus_text(index: int, record: TenderRecord) -> str:
    lines = [
        f"序号：{index}",
        f"标题：{record.title}",
        f"来源：{record.source}",
        f"发布时间：{record.publish_date or '未识别'}",
        f"链接：{record.url or ''}",
        f"开标/截止：{record.deadline or '未识别'}",
        f"风险：{record.risk or '需人工确认截止时间'}",
        f"摘要：{record.summary or ''}",
    ]
    if record.llm_summary:
        lines.append(f"模型摘要：{record.llm_summary}")
    if record.llm_risk:
        lines.append(f"模型风险：{record.llm_risk}")
    if record.action_suggestion:
        lines.append(f"行动建议：{record.action_suggestion}")
    if record.attachment_urls:
        lines.append(f"附件：{'；'.join(record.attachment_urls)}")
    return "\n".join(lines) + "\n"


def _safe_text_filename(value: str) -> str:
    clean = re.sub(r'[<>:"/\\|?*\s]+', "_", value).strip("._")
    return (clean or "record")[:80]


def _resolve_raw_text_dir(raw_text_dir: str) -> Path:
    output_dir = Path(load_config().get("output_dir", "outputs")).resolve()
    candidate = Path(raw_text_dir)
    if not candidate.is_absolute():
        candidate = Path.cwd() / candidate
    resolved = candidate.resolve()
    try:
        resolved.relative_to(output_dir)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="原文语料目录不在输出目录内") from exc
    if not resolved.exists() or not resolved.is_dir():
        raise HTTPException(status_code=404, detail="原文语料目录不存在")
    return resolved


def _load_corpus_items(raw_dir: Path) -> list[dict[str, str]]:
    items: list[dict[str, str]] = []
    for path in sorted(raw_dir.glob("*.txt"))[:80]:
        text = path.read_text(encoding="utf-8", errors="replace").strip()
        if not text:
            continue
        items.append(
            {
                "file": path.name,
                "title": _extract_corpus_field(text, "标题") or path.stem,
                "source": _extract_corpus_field(text, "来源"),
                "url": _extract_corpus_field(text, "链接"),
                "risk": _extract_corpus_field(text, "风险"),
                "summary": _extract_corpus_field(text, "摘要"),
                "text": text,
            }
        )
    return items


def _extract_corpus_field(text: str, label: str) -> str:
    match = re.search(rf"^{re.escape(label)}[:：]\s*(.+)$", text, flags=re.MULTILINE)
    return match.group(1).strip() if match else ""


def _select_corpus_items(items: list[dict[str, str]], question: str, limit: int = 6) -> list[dict[str, str]]:
    terms = _question_terms(question)

    def score(item: dict[str, str]) -> tuple[int, int]:
        haystack = f"{item['title']} {item['summary']} {item['risk']} {item['text']}"
        matched = sum(1 for term in terms if term and term in haystack)
        urgency = sum(1 for word in ("高风险", "中风险", "截止", "开标", "优先", "行动建议") if word in haystack)
        return matched + urgency, -len(haystack)

    ranked = sorted(items, key=score, reverse=True)
    return ranked[:limit]


def _question_terms(question: str) -> list[str]:
    words = re.findall(r"[A-Za-z0-9]+|[\u4e00-\u9fff]{2,}", question)
    if words:
        return words
    return [char for char in question if char.strip()]


def _ask_messages(question: str, items: list[dict[str, str]]) -> list[dict[str, str]]:
    context = [
        {
            "index": index,
            "title": item["title"],
            "source": item["source"],
            "url": item["url"],
            "risk": item["risk"],
            "summary": item["summary"],
            "text": item["text"][:1200],
        }
        for index, item in enumerate(items, start=1)
    ]
    return [
        {
            "role": "system",
            "content": (
                "你是招投标原文问答 Agent。只能基于给定原文回答，不能编造金额、联系人、时间。"
                "输出合法 JSON：{\"answer\":\"直接回答\", \"missing_info\":[\"缺失信息\"]}。"
            ),
        },
        {
            "role": "user",
            "content": f"问题：{question}\n原文片段：{json.dumps(context, ensure_ascii=False)}",
        },
    ]


def _fallback_corpus_answer(question: str, items: list[dict[str, str]]) -> dict:
    focus = []
    for item in items[:3]:
        risk = item.get("risk") or "需人工确认风险"
        summary = item.get("summary") or item.get("text", "")[:90]
        focus.append(f"{item['title']}（{risk}）：{summary}")
    answer = (
        f"基于已保存的原文语料，建议先关注：{'；'.join(focus)}。"
        "下一步可打开引用链接核验公告原文、确认截止时间和投标材料要求。"
    )
    return {
        "answer": answer,
        "citations": _citation_payload(items[:3]),
        "missing_info": ["如需更精确排序，请在公告原文中补充预算金额、资格条件和开标地点。"],
    }


def _citation_payload(items: list[dict[str, str]]) -> list[dict[str, str]]:
    return [
        {
            "file": item["file"],
            "title": item["title"],
            "source": item["source"],
            "url": item["url"],
            "snippet": item["summary"] or item["text"][:160],
        }
        for item in items
    ]


def _resolve_output_file(filename: str) -> Path:
    if Path(filename).name != filename or not filename.endswith(".docx"):
        raise HTTPException(status_code=400, detail="非法文件名")
    output_dir = Path(load_config().get("output_dir", "outputs")).resolve()
    output = (output_dir / filename).resolve()
    if output.parent != output_dir or not output.exists():
        raise HTTPException(status_code=404, detail="文件不存在")
    return output


def _normalize_cookie(raw: str) -> str:
    value = raw.strip()
    for line in value.splitlines():
        if line.lower().startswith("cookie:"):
            value = line.split(":", 1)[1].strip()
            break
    if value.lower().startswith("cookie:"):
        value = value.split(":", 1)[1].strip()
    if len(value) > 20000:
        raise HTTPException(status_code=400, detail="Cookie 内容过长，请只粘贴 jianyu360.cn 请求中的 Cookie。")
    if "=" not in value:
        raise HTTPException(status_code=400, detail="Cookie 格式不对，请粘贴形如 a=b; c=d 的内容。")
    return value


def _normalize_base_url(raw: str) -> str:
    value = raw.strip()
    value = re.sub(r"/chat/completions/?$", "", value, flags=re.IGNORECASE).rstrip("/")
    parsed = urlparse(value)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise HTTPException(status_code=400, detail="模型 URL 格式不对，请填写 http(s)://.../v1。")
    return value


def _normalize_api_key(raw: str) -> str | None:
    value = re.sub(r"\s+", "", raw or "")
    return value or None


def _environment_config_payload(config: dict) -> dict:
    llm_config = config.get("llm", {}) or {}
    cookies = config.get("login_cookies", {}) or {}
    api_key, api_key_source = resolve_llm_api_key(config)
    jianyu_cookie = str(cookies.get("jianyu360") or "")
    return {
        "llm": {
            "enabled": bool(llm_config.get("enabled", False)) and bool(api_key),
            "base_url": str(llm_config.get("base_url", "http://218.28.9.108:50053/v1")).rstrip("/"),
            "model": llm_config.get("model", "kimi-k2.6"),
            "api_key_configured": bool(api_key),
            "api_key_source": api_key_source,
            "recommended_models": RECOMMENDED_MODELS,
        },
        "cookies": {
            "jianyu360": {
                "configured": bool(jianyu_cookie.strip()),
                "source": "config.local.json / config.json" if jianyu_cookie.strip() else "",
            }
        },
    }


def _write_local_environment_config(
    *,
    base_url: str,
    model: str,
    api_key: str | None,
    cookie: str | None,
) -> None:
    for path in (Path("config.local.json"), Path("config.json")):
        data = _read_json_object(path)
        llm_config = data.setdefault("llm", {})
        llm_config["enabled"] = True
        llm_config["base_url"] = base_url
        llm_config["model"] = model
        llm_config.setdefault("api_key_env", "HACKATHON_API_KEY")
        if api_key is not None:
            llm_config["api_key"] = api_key
            llm_config["api_key_file"] = ""
        if cookie is not None:
            data.setdefault("login_cookies", {})["jianyu360"] = cookie
        _write_json_object(path, data)


def _write_local_cookie(name: str, value: str) -> None:
    for path in (Path("config.local.json"), Path("config.json")):
        data = _read_json_object(path)
        data.setdefault("login_cookies", {})[name] = value
        _write_json_object(path, data)


def _read_json_object(path: Path) -> dict:
    if not path.exists():
        return {}
    loaded = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(loaded, dict):
        raise HTTPException(status_code=400, detail=f"{path.name} 不是 JSON 对象配置。")
    return loaded


def _write_json_object(path: Path, data: dict) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _recent_files() -> list[dict[str, str]]:
    output_dir = Path(load_config().get("output_dir", "outputs"))
    if not output_dir.exists():
        return []
    files = sorted(output_dir.glob("*.docx"), key=lambda path: path.stat().st_mtime, reverse=True)[:8]
    return [
        {
            "name": path.name,
            "size": f"{path.stat().st_size / 1024:.1f} KB",
            "download_url": f"/download/{quote(path.name)}",
        }
        for path in files
    ]


def _recent_tasks() -> list[dict[str, str]]:
    config = load_config()
    storage = Storage(config.get("database", "data/state.db"))
    tasks = [_task_payload(task) for task in storage.list_tasks()]
    return [task for task in tasks if _is_schedule_task(task)]


def _task_payload(task: dict[str, str]) -> dict[str, object]:
    payload = _safe_intent_payload(task.get("intent_json"))
    intent = _intent_from_payload(task.get("query", ""), payload)
    schedule_info = _schedule_info(intent) if intent else _schedule_info_from_raw(task.get("query", ""), payload)
    task_id = task.get("task_id", "")
    next_run_time = task.get("next_run_time") or payload.get("next_run_time") or _scheduler_next_run_time(task_id)
    last_run_at = task.get("last_run_at") or payload.get("last_run_at") or None
    last_status = task.get("last_status") or payload.get("last_status") or None
    last_new_count = _coerce_int(task.get("last_new_count") or payload.get("last_new_count"), 0)
    return {
        **task,
        "frequency": schedule_info["frequency"],
        "send_time": schedule_info["send_time"],
        "weekday": schedule_info["weekday"],
        "month_day": schedule_info["month_day"],
        "interval_minutes": schedule_info["interval_minutes"],
        "run_date": schedule_info["run_date"],
        "is_scheduled": schedule_info["is_scheduled"],
        "schedule_label": schedule_info["schedule_label"],
        "next_run_time": _format_task_time(next_run_time),
        "last_run_at": _format_task_time(last_run_at),
        "last_status": last_status,
        "last_output_path": task.get("last_output_path") or payload.get("last_output_path") or None,
        "last_new_count": last_new_count,
        "status_label": _task_status_label(last_status),
        "completion_text": _task_completion_text(last_status, last_run_at),
    }


def _is_schedule_task(task: dict[str, object]) -> bool:
    return bool(task.get("frequency"))


def _schedule_summary(tasks: list[dict[str, object]]) -> dict[str, object]:
    total = len(tasks)
    completed = sum(1 for task in tasks if str(task.get("last_status") or "").lower() == "success")
    failed = sum(1 for task in tasks if str(task.get("last_status") or "").lower() in {"failed", "invalid"})
    pending = max(0, total - completed - failed)
    next_run = next((str(task.get("next_run_time")) for task in tasks if task.get("next_run_time")), "暂无定时任务")
    return {
        "total": total,
        "pending": pending,
        "completed": completed,
        "failed": failed,
        "next_run": next_run,
    }


def _schedule_overview(summary: dict[str, object]) -> str:
    total = html.escape(str(summary.get("total", 0)))
    pending = html.escape(str(summary.get("pending", 0)))
    completed = html.escape(str(summary.get("completed", 0)))
    failed = html.escape(str(summary.get("failed", 0)))
    next_run = html.escape(str(summary.get("next_run") or "暂无定时任务"))
    return (
        f'<div id="scheduleOverview" class="schedule-overview" data-schedule-overview>'
        f'<div class="schedule-overview-head"><strong>任务总览</strong><span>已创建 {total} 个</span></div>'
        f'<div class="schedule-overview-grid">'
        f'<span><em>待运行</em><b>{pending}</b></span>'
        f'<span><em>已完成</em><b>{completed}</b></span>'
        f'<span><em>失败</em><b>{failed}</b></span>'
        f'<span class="wide"><em>下一次运行</em><b>{next_run}</b></span>'
        f'</div></div>'
    )


def _format_task_time(value: object) -> str | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        current = value.astimezone(SHANGHAI_TZ) if value.tzinfo else value
        return current.strftime("%Y-%m-%d %H:%M")
    text = str(value).strip()
    if not text:
        return None
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return text
    if parsed.tzinfo:
        parsed = parsed.astimezone(SHANGHAI_TZ)
    return parsed.strftime("%Y-%m-%d %H:%M")


def _coerce_int(value: object, default: int = 0) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _optional_int(value: object) -> int | None:
    if value in (None, ""):
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _optional_date(value: object) -> date | None:
    if value in (None, ""):
        return None
    if isinstance(value, datetime):
        return value.astimezone(SHANGHAI_TZ).date() if value.tzinfo else value.date()
    if isinstance(value, date):
        return value
    try:
        return datetime.fromisoformat(str(value)).date()
    except ValueError:
        return None


def _task_status_label(status: object) -> str:
    status_text = str(status or "").lower()
    return {
        "success": "已完成",
        "failed": "失败",
        "scheduled": "待运行",
        "invalid": "需重建",
        "running": "运行中",
    }.get(status_text, "未运行")


def _task_completion_text(status: object, last_run_at: object) -> str:
    status_text = str(status or "").lower()
    display_time = _format_task_time(last_run_at)
    if status_text == "success":
        return f"{display_time} 定时任务已完成" if display_time else "定时任务已完成"
    if status_text == "failed":
        return f"{display_time} 定时任务失败" if display_time else "定时任务失败"
    return ""


def _safe_intent_payload(raw: str | None) -> dict:
    if not raw:
        return {}
    try:
        payload = json.loads(raw)
    except json.JSONDecodeError:
        return {}
    return payload if isinstance(payload, dict) else {}


def _intent_from_payload(query: str, payload: dict) -> QueryIntent | None:
    try:
        return QueryIntent(
            raw_query=str(payload.get("raw_query") or query or ""),
            keyword=str(payload.get("keyword") or ""),
            region=payload.get("region"),
            start_date=datetime.fromisoformat(str(payload["start_date"])).date(),
            end_date=datetime.fromisoformat(str(payload["end_date"])).date(),
            frequency=payload.get("frequency"),
            send_time=payload.get("send_time"),
            weekday=payload.get("weekday"),
            month_day=_optional_int(payload.get("month_day")),
            interval_minutes=_optional_int(payload.get("interval_minutes")),
            run_date=_optional_date(payload.get("run_date")),
            province=payload.get("province"),
            city=payload.get("city"),
            district=payload.get("district"),
        )
    except (KeyError, TypeError, ValueError):
        return None


def _schedule_info_from_raw(query: str | None, payload: dict | None = None) -> dict[str, object]:
    payload = payload or {}
    raw_query = str(payload.get("raw_query") or query or "")
    try:
        intent = parse_query(raw_query)
    except Exception:
        return _empty_schedule_info()
    if payload.get("frequency") is not None or payload.get("send_time") is not None:
        intent = QueryIntent(
            raw_query=intent.raw_query,
            keyword=intent.keyword,
            region=intent.region,
            start_date=intent.start_date,
            end_date=intent.end_date,
            frequency=payload.get("frequency"),
            send_time=payload.get("send_time"),
            weekday=payload.get("weekday"),
            month_day=_optional_int(payload.get("month_day")),
            interval_minutes=_optional_int(payload.get("interval_minutes")),
            run_date=_optional_date(payload.get("run_date")),
            province=intent.province,
            city=intent.city,
            district=intent.district,
        )
    return _schedule_info(intent)


def _empty_schedule_info() -> dict[str, object]:
    return {
        "frequency": None,
        "send_time": None,
        "weekday": None,
        "month_day": None,
        "interval_minutes": None,
        "run_date": None,
        "is_scheduled": False,
        "schedule_label": "非定时任务",
    }


def _schedule_info(intent: QueryIntent) -> dict[str, object]:
    raw_query = intent.raw_query or ""
    interval_minutes = intent.interval_minutes or _parse_interval_minutes(raw_query)
    send_time = intent.send_time or _parse_local_send_time(raw_query)
    weekday = intent.weekday or _parse_weekday(raw_query)
    month_day = intent.month_day or _parse_month_day(raw_query)
    frequency = intent.frequency
    if interval_minutes:
        frequency = "minutely"
    elif weekday and (frequency == "weekly" or "每周" in raw_query):
        frequency = "weekly"
    elif month_day and (frequency == "monthly" or "每月" in raw_query):
        frequency = "monthly"
    elif re.search(r"每天|每日", raw_query):
        frequency = "daily"
    elif send_time and _looks_like_once_schedule(raw_query):
        frequency = "once"

    run_date = None
    if frequency == "once":
        run_dt = _once_run_datetime_from_intent(intent, send_time) or _once_run_datetime(raw_query, send_time)
        if run_dt:
            run_date = run_dt.strftime("%Y-%m-%d %H:%M")
        else:
            run_date = _once_run_display_text(intent, send_time)

    is_scheduled = bool(frequency and (frequency != "once" or run_date))
    label = _schedule_label(frequency, send_time, weekday, month_day, interval_minutes, run_date, is_scheduled)
    return {
        "frequency": frequency,
        "send_time": send_time,
        "weekday": weekday,
        "month_day": month_day,
        "interval_minutes": interval_minutes,
        "run_date": run_date,
        "is_scheduled": is_scheduled,
        "schedule_label": label,
    }


def _parse_interval_minutes(query: str) -> int | None:
    if "每分钟" in query:
        return 1
    match = re.search(r"每\s*([0-9一二三四五六七八九十两]+)\s*分钟", query)
    if not match:
        return None
    value = _number_text_to_int(match.group(1))
    if not value:
        return None
    return max(1, min(value, 1440))


def _parse_weekday(query: str) -> str | None:
    match = re.search(r"每\s*周\s*([一二三四五六日天1-7])", query)
    if not match:
        return None
    return {
        "一": "mon",
        "二": "tue",
        "三": "wed",
        "四": "thu",
        "五": "fri",
        "六": "sat",
        "日": "sun",
        "天": "sun",
        "1": "mon",
        "2": "tue",
        "3": "wed",
        "4": "thu",
        "5": "fri",
        "6": "sat",
        "7": "sun",
    }.get(match.group(1))


def _parse_month_day(query: str) -> int | None:
    match = re.search(r"每\s*月\s*([0-9一二三四五六七八九十两]+)\s*(?:日|号)?", query)
    if not match:
        return None
    value = _number_text_to_int(match.group(1))
    if not value:
        return None
    return max(1, min(value, 31))


def _parse_local_send_time(query: str) -> str | None:
    match = re.search(
        r"(?:今天|明天|后天)?\s*(早上|上午|中午|下午|晚上)?\s*"
        r"([0-9]{1,2}|[零一二三四五六七八九十两]{1,3})\s*(?::|：|点|时)\s*"
        r"([0-9]{1,2}|[零一二三四五六七八九十两]{1,3}|半)?(?:分)?",
        query,
    )
    if not match:
        return None
    meridiem, hour_text, minute_text = match.groups()
    hour = _number_text_to_int(hour_text)
    if hour is None:
        return None
    if minute_text == "半":
        minute = 30
    elif minute_text:
        minute = _number_text_to_int(minute_text)
    else:
        minute = 0
    if minute is None:
        return None
    if meridiem in {"下午", "晚上"} and hour < 12:
        hour += 12
    elif meridiem == "中午" and hour < 11:
        hour += 12
    elif meridiem in {"早上", "上午"} and hour == 12:
        hour = 0
    hour = max(0, min(hour, 23))
    minute = max(0, min(minute, 59))
    return f"{hour:02d}:{minute:02d}"


def _number_text_to_int(value: str) -> int | None:
    text = str(value).strip()
    if not text:
        return None
    if text.isdigit():
        return int(text)
    digits = {"零": 0, "一": 1, "二": 2, "两": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9}
    if text in digits:
        return digits[text]
    if "十" in text:
        left, _, right = text.partition("十")
        tens = digits.get(left, 1) if left else 1
        ones = digits.get(right, 0) if right else 0
        return tens * 10 + ones
    return None


def _looks_like_once_schedule(query: str) -> bool:
    if re.search(r"今天|明天|后天", query):
        return True
    return bool(re.search(r"发送|推送|提醒|发给我|给我", query))


def _once_run_datetime(query: str, send_time: str | None) -> datetime | None:
    if not send_time:
        return None
    now = _current_local_datetime()
    day_offset = 0
    if "明天" in query:
        day_offset = 1
    elif "后天" in query:
        day_offset = 2
    hour, minute = [int(part) for part in send_time.split(":", 1)]
    run_dt = (now + timedelta(days=day_offset)).replace(hour=hour, minute=minute, second=0, microsecond=0)
    if run_dt <= now:
        return None
    return run_dt


def _once_run_datetime_from_intent(intent: QueryIntent, send_time: str | None) -> datetime | None:
    if not send_time or not intent.run_date:
        return None
    run_day = _optional_date(intent.run_date)
    if not run_day:
        return None
    hour, minute = [int(part) for part in send_time.split(":", 1)]
    run_dt = datetime.combine(run_day, datetime.min.time(), tzinfo=SHANGHAI_TZ).replace(hour=hour, minute=minute)
    if run_dt <= _current_local_datetime():
        return None
    return run_dt


def _once_run_display_text(intent: QueryIntent, send_time: str | None) -> str | None:
    if not send_time:
        return None
    run_day = _optional_date(intent.run_date)
    if not run_day:
        return None
    return f"{run_day.isoformat()} {send_time}"


def _current_local_datetime() -> datetime:
    return datetime.now(SHANGHAI_TZ)


def _schedule_label(
    frequency: str | None,
    send_time: str | None,
    weekday: str | None,
    month_day: int | None,
    interval_minutes: int | None,
    run_date: str | None,
    is_scheduled: bool,
) -> str:
    if not is_scheduled:
        return "非定时任务"
    display_time = send_time or "09:00"
    if frequency == "minutely":
        return f"每{interval_minutes or 1}分钟"
    if frequency == "weekly":
        weekday_label = {"mon": "一", "tue": "二", "wed": "三", "thu": "四", "fri": "五", "sat": "六", "sun": "日"}.get(
            weekday or "",
            "",
        )
        return f"每周{weekday_label} {display_time}" if weekday_label else f"每周 {display_time}"
    if frequency == "monthly":
        return f"每月{month_day or 1}日 {display_time}"
    if frequency == "once":
        return f"单次 {run_date}" if run_date else "单次时间已过"
    if frequency == "daily":
        return f"每日 {display_time}"
    return f"{frequency} {display_time}".strip()


def _looks_like_unscheduled_error(message: str) -> bool:
    lowered = message.lower()
    return any(token in lowered for token in ("无定时", "没有定时", "定时语义", "frequency", "schedule"))


def _align_registered_schedule(task_id: str, intent: QueryIntent, schedule_info: dict[str, object]) -> str:
    if (
        schedule_info.get("frequency") == intent.frequency
        and schedule_info.get("send_time") == intent.send_time
    ):
        return task_id
    try:
        config = load_config()
        storage = Storage(config.get("database", "data/state.db"))
    except Exception:
        return task_id
    if not storage.get_task(task_id):
        return task_id
    corrected = QueryIntent(
        raw_query=intent.raw_query,
        keyword=intent.keyword,
        region=intent.region,
        start_date=intent.start_date,
        end_date=intent.end_date,
        frequency=schedule_info.get("frequency") if isinstance(schedule_info.get("frequency"), str) else None,
        send_time=schedule_info.get("send_time") if isinstance(schedule_info.get("send_time"), str) else None,
        province=intent.province,
        city=intent.city,
        district=intent.district,
    )
    corrected_task_id = storage.save_task(corrected)
    if corrected_task_id != task_id:
        storage.delete_task(task_id)
    return corrected_task_id


def _scheduler_next_run_time(task_id: str) -> str | None:
    scheduler = getattr(scheduler_runtime, "_WEB_SCHEDULER", None)
    if not scheduler or not getattr(scheduler, "running", False):
        return None
    try:
        job = scheduler.get_job(task_id)
    except Exception:
        return None
    run_time = getattr(job, "next_run_time", None) if job else None
    if not run_time:
        return None
    if isinstance(run_time, datetime):
        if run_time.tzinfo:
            run_time = run_time.astimezone(SHANGHAI_TZ)
        return run_time.strftime("%Y-%m-%d %H:%M")
    return str(run_time)


def _result_page(title: str, payload: dict) -> str:
    download = payload.get("download_url")
    download_button = f'<a class="button" href="{download}">下载 Word</a>' if download else ""
    return f"""
<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{title}</title>
  <style>{_css()}</style>
</head>
<body>
<main class="shell">
  <a class="back" href="/">返回工作台</a>
  <section class="panel">
    <h1>{title}</h1>
    <p class="muted">文件已生成：{payload.get("file_name", "")}</p>
    <div class="actions">{download_button}</div>
    <pre>{_escape_dict(payload)}</pre>
  </section>
</main>
</body>
</html>
"""


def _route_nav() -> str:
    return (
        '<nav class="route-nav" aria-label="页面返回导航">'
        '<button type="button" class="secondary" data-route-back>返回上一页</button>'
        '<a class="button secondary" href="#/home" data-route-home>返回首页</a>'
        "</nav>"
    )


def _page(files: list[dict[str, str]], tasks: list[dict[str, str]]) -> str:
    file_items = "".join(_history_file_item(item) for item in files) or "<li><span>暂无历史 Word 文件</span></li>"
    task_items = "".join(_task_item(task) for task in tasks) or "<li><span>暂无定时任务</span></li>"
    schedule_overview = _schedule_overview(_schedule_summary(tasks))
    return f"""
<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>招投标信息聚合工具</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Noto+Serif+SC:wght@500;700;900&family=Unbounded:wght@500;700&display=swap" rel="stylesheet">
  <style>{_css()}</style>
</head>
<body>
<main class="workspace">
  <section id="homeView" class="view view-home" data-view="home">
    <section class="hero">
      <div class="hero-copy">
        <p class="eyebrow">BID INTEL DESK / 赛题演示操作台</p>
        <h1><span>招投标</span><span>情报投递台</span></h1>
        <p class="lead">输入一句自然语言，把分散的公告、登录态来源、风险截止时间和 Word 汇总收进同一份可复核档案。</p>
        <div class="hero-strip">
          <span>意图解析</span>
          <span>多源抓取</span>
          <span>风险预警</span>
          <span>Word 交付</span>
          <a href="#/config">配置环境</a>
        </div>
      </div>
      <div class="archive-stage" aria-hidden="true">
        <div class="archive-case">
          <div class="case-tab">SOURCE</div>
          <div class="case-label">
            <span>TENDER DOSSIER</span>
            <strong>招标卷宗</strong>
            <em>DOCX READY</em>
          </div>
          <div class="case-index">
            <span>公开源</span>
            <span>登录态</span>
            <span>证据链</span>
          </div>
        </div>
        <div class="evidence-sheet">
          <span></span><span></span><span></span><span></span>
          <strong>REPORT</strong>
        </div>
        <div class="scan-ring"></div>
        <div class="audit-seal">可审计</div>
      </div>
    </section>

    <section class="desk">
      <div class="command-panel">
        <div class="panel-head">
          <div>
            <p class="eyebrow">QUERY SLIP</p>
            <h2>一句话派发任务</h2>
          </div>
          <span class="status-pill">本地运行</span>
        </div>
        <label for="query">自然语言需求</label>
        <textarea id="query" spellcheck="false">最近1个月安徽省服务器招标信息都有哪些</textarea>
        <div class="process-rail">
          <span>解析</span>
          <span>确认</span>
          <span>接力</span>
          <span>报告</span>
        </div>
        <div class="examples" aria-label="示例问题">
          <button type="button" data-example="最近1个月安徽省服务器招标信息都有哪些">安徽服务器</button>
          <button type="button" data-example="最近12个月软件招标信息都有哪些">软件招标</button>
          <button type="button" data-example="最近3个月上海充电桩招标信息都有哪些，请汇总后每天9:00发送给我">上海充电桩定时</button>
        </div>
        <div class="actions action-strip">
          <button id="parseBtn" type="button" class="secondary"><span>解析意图</span></button>
          <button id="runBtn" type="button" disabled title="请先解析意图"><span>生成 Word</span></button>
          <button id="scheduleBtn" type="button" class="ghost"><span>定时任务</span></button>
          <button id="healthBtn" type="button" class="secondary"><span>真实来源体检</span></button>
          <button id="environmentConfigBtn" type="button" class="secondary"><span>配置环境</span></button>
        </div>
        <div id="progress" class="progress" hidden>
          <div class="bar"><span></span></div>
          <p>正在分拣来源、抽取字段并封装报告...</p>
        </div>
        <div id="result" class="result" hidden></div>
      </div>

      <aside class="side-board">
        <div class="side-section">
          <p class="eyebrow">WORKFLOW</p>
          <h2>分步回退</h2>
          <ul class="history-list">
            <li><a href="#/confirm">生成确认</a><span>确认解析结果再生成 Word</span></li>
            <li><a href="#/corpus">原文问答</a><span>用 TXT 证据库追问 AI</span></li>
            <li><a href="#/archive">档案自动化</a><span>历史文件和定时任务</span></li>
            <li><a href="#/doctor">真实来源体检</a><span>单独检查模型、依赖和来源状态</span></li>
            <li><a href="#/config">配置环境</a><span>模型 URL、API Key 和本地 Cookie</span></li>
          </ul>
        </div>
      </aside>
    </section>
  </section>

  <section id="confirmView" class="view" data-view="confirm">
    <div class="route-shell">
      {_route_nav()}
      <section class="panel route-card">
        <p class="eyebrow">CONFIRM DOSSIER</p>
        <h2>确认后生成 Word</h2>
        <p class="muted">先核对意图解析结果，确认无误后再进入 Agent 接力生成流程。</p>
        <div id="confirmResult" class="result"></div>
        <div class="actions">
          <button id="startWordBtn" type="button"><span>前往生成 Word</span></button>
        </div>
      </section>
    </div>
  </section>

  <section id="agentView" class="view" data-view="agent">
    <div class="route-shell">
      {_route_nav()}
      <section id="agentRunConsole" class="agent-run route-agent" aria-live="polite" data-agent-run>
        <div class="mission-head">
          <div>
            <p class="eyebrow">Agent Run Console</p>
            <h2>Agent 逐步生成 Word</h2>
          </div>
          <a class="button secondary" href="#/confirm">返回确认</a>
        </div>
        <div class="agent-run-body">
          <div>
            <p class="muted">生成开始后，Agent 会按任务顺序逐个出现、说明当前工作并推进进度。</p>
            <div id="agentCompletedRail" class="agent-completed-rail" aria-label="已完成 Agent"></div>
          </div>
          <article id="agentActiveCard" class="agent-active-card"></article>
        </div>
        <div id="agentRunLog" class="mission-log">点击“前往生成 Word”后开始接力。</div>
        <div class="actions">
          <button id="viewReportBtn" type="button" disabled data-report-ready="false" title="Word 成稿 Agent 跑到 100% 后才能查看报告。"><span>等待成稿完成</span></button>
        </div>
      </section>
    </div>
  </section>

  <section id="reportView" class="view" data-view="report">
    <div class="route-shell">
      {_route_nav()}
      <section class="panel route-card">
        <div class="panel-head">
          <div>
            <p class="eyebrow">REPORT ROOM</p>
            <h2>报告总览</h2>
          </div>
          <div class="actions route-actions">
            <a class="button secondary" href="#/agent">查看接力</a>
            <a class="button" href="#/corpus">原文问答</a>
          </div>
        </div>
        <div id="reportResult" class="result"></div>
      </section>
    </div>
  </section>

  <section id="corpusView" class="view" data-view="corpus">
    <div class="route-shell">
      {_route_nav()}
      <section class="panel route-card">
        <div class="panel-head">
          <div>
            <p class="eyebrow">RAW TEXT AI</p>
            <h2>原文问答 Agent</h2>
          </div>
          <a class="button secondary" href="#/report">返回报告</a>
        </div>
        <div id="corpusResult" class="result"></div>
      </section>
    </div>
  </section>

  <section id="archiveView" class="view" data-view="archive">
    <div class="route-shell">
      {_route_nav()}
    </div>
    <div class="archive-layout">
      <div class="side-section">
        <p class="eyebrow">ARCHIVE</p>
        <h2>历史文件</h2>
        <ul class="history-list history-scroll-window">{file_items}</ul>
      </div>
      <div class="side-section">
        <p class="eyebrow">SCHEDULE</p>
        <h2>定时任务</h2>
        {schedule_overview}
        <ul id="scheduleList" class="list task-list" data-task-list>{task_items}</ul>
      </div>
    </div>
  </section>

  <section id="configView" class="view" data-view="config">
    <div class="route-shell">
      {_route_nav()}
      <section class="panel route-card">
        <div class="panel-head">
          <div>
            <p class="eyebrow">ENVIRONMENT</p>
            <h2>配置环境</h2>
          </div>
          <div class="actions route-actions">
            <a class="button secondary" href="#/doctor">查看体检</a>
          </div>
        </div>
        <form id="environmentConfigForm" class="config-form">
          <div class="config-grid">
            <label>
              <span>模型 URL</span>
              <input id="llmBaseUrl" name="base_url" type="url" autocomplete="off" required>
            </label>
            <label>
              <span>模型名称</span>
              <input id="llmModel" name="model" type="text" autocomplete="off">
            </label>
            <label>
              <span>API Key</span>
              <input id="llmApiKey" name="api_key" type="password" autocomplete="new-password" placeholder="已配置可留空">
            </label>
            <label class="wide">
              <span>本地 Cookie</span>
              <textarea id="jianyuCookie" name="cookie" class="config-cookie-input" spellcheck="false" placeholder="Cookie: SESSION=..."></textarea>
            </label>
          </div>
          <div class="actions">
            <button id="saveEnvironmentConfigBtn" type="submit"><span>确认导入</span></button>
            <button id="refreshEnvironmentConfigBtn" type="button" class="secondary"><span>刷新状态</span></button>
          </div>
        </form>
        <div id="environmentConfigResult" class="result"></div>
      </section>
    </div>
  </section>

  <section id="doctorView" class="view" data-view="doctor">
    <div class="route-shell">
      {_route_nav()}
      <section class="panel route-card">
        <div class="panel-head">
          <div>
            <p class="eyebrow">SOURCE DOCTOR</p>
            <h2>真实来源体检</h2>
          </div>
          <div class="actions route-actions">
            <a class="button secondary" href="#/archive">查看档案</a>
            <button id="doctorHealthBtn" type="button" class="secondary"><span>运行体检</span></button>
          </div>
        </div>
        <p class="muted">这里单独展示依赖、模型 API Key、登录态 Cookie 和真实来源 smoke 结果，不再和定时任务状态混在同一个页面。</p>
        <div id="doctorResult" class="result"></div>
      </section>
    </div>
  </section>
</main>
<script>{_js()}</script>
</body>
</html>
"""


def _history_file_item(item: dict[str, str]) -> str:
    name = html.escape(item["name"])
    download_url = html.escape(item["download_url"], quote=True)
    return (
        f'<li><a href="{download_url}">{name}</a>'
        f'<span>{html.escape(item["size"])}</span>'
        f'<button type="button" class="history-corpus-btn" data-history-corpus '
        f'data-file-name="{name}" data-download-url="{download_url}">问原文</button></li>'
    )


def _task_item(task: dict[str, str]) -> str:
    task_id = html.escape(str(task.get("task_id", "")), quote=True)
    query = html.escape(str(task.get("query", "")))
    schedule_label = html.escape(str(task.get("schedule_label") or "非定时任务"))
    next_run_time = html.escape(str(task.get("next_run_time") or "暂未绑定"))
    last_status = str(task.get("last_status") or "")
    status_label = html.escape(str(task.get("status_label") or _task_status_label(last_status)))
    completion_text = str(task.get("completion_text") or _task_completion_text(last_status, task.get("last_run_at")) or "")
    status_line = html.escape(completion_text or f"状态：{status_label}")
    last_output_path = html.escape(str(task.get("last_output_path") or "暂无输出"))
    last_new_count = _coerce_int(task.get("last_new_count"), 0)
    status_class = html.escape(_task_status_class(last_status), quote=True)
    return (
        f'<li data-task-id="{task_id}">'
        f'<div class="task-item-row {status_class}">'
        f'<button type="button" class="task-cancel-btn" data-task-cancel data-task-id="{task_id}" title="取消这个定时任务">取消</button>'
        f'<div class="task-item-body">'
        f'<div class="task-title-row"><strong>{query}</strong><span class="task-state-pill">运行状态：{status_label}</span></div>'
        f'<span class="task-status-line">{status_line}</span>'
        f'<div class="task-meta-grid">'
        f'<span aria-label="调度：{schedule_label}"><em>调度</em><b>{schedule_label}</b></span>'
        f'<span aria-label="下一次：{next_run_time}"><em>下一次</em><b>{next_run_time}</b></span>'
        f'<span aria-label="新增：{last_new_count} 条"><em>新增</em><b>{last_new_count} 条</b></span>'
        f'<span aria-label="输出：{last_output_path}"><em>输出</em><b>{last_output_path}</b></span>'
        f'</div></div>'
        f"</div></li>"
    )


def _task_status_class(status: object) -> str:
    status_text = str(status or "").lower()
    if status_text == "success":
        return "task-success"
    if status_text == "failed":
        return "task-failed"
    if status_text == "invalid":
        return "task-invalid"
    return "task-pending"


def _css() -> str:
    return """
:root { color-scheme: light; --paper:#f7f0df; --ink:#16130e; --muted:#5c625f; --line:#2a241a; --panel:#fff9ea; --blue:#173f78; --blue2:#dce8f3; --green:#0c6f63; --red:#bc342b; --gold:#c58b2d; --shadow:rgba(14, 29, 52, .20); --serif:'Noto Serif SC','Songti SC','STSong',serif; --display:'Unbounded','Noto Serif SC',serif; }
* { box-sizing: border-box; scrollbar-width:none; -ms-overflow-style:none; }
*::-webkit-scrollbar { width:0; height:0; display:none; }
*::-webkit-scrollbar-track { background:transparent; }
*::-webkit-scrollbar-thumb { background:transparent; }
*::-webkit-scrollbar-corner { background:transparent; }
body { margin: 0; min-height: 100vh; font-family: var(--serif); background:
  linear-gradient(90deg, rgba(23,63,120,.98) 0 16px, transparent 16px),
  radial-gradient(circle at 18% 12%, rgba(23,63,120,.22), transparent 28%),
  radial-gradient(circle at 84% 8%, rgba(188,52,43,.16), transparent 22%),
  linear-gradient(135deg, #f7f1e1 0%, #dbe8ef 54%, #f4e4c5 100%); color: var(--ink); }
body::before { content:""; position:fixed; inset:0; pointer-events:none; opacity:.34; background-image:linear-gradient(rgba(22,19,14,.05) 1px, transparent 1px), linear-gradient(90deg, rgba(22,19,14,.045) 1px, transparent 1px); background-size:22px 22px; mix-blend-mode:multiply; }
.workspace { width:min(1380px, 100%); margin:0 auto; padding:0 clamp(16px, 3vw, 44px) 56px; position:relative; }
.view { display:none; }
.view.active { display:block; animation:panelRise .24s ease both; }
.route-shell { width:min(1180px, 100%); margin:18px auto 0; }
.route-nav { display:flex; justify-content:flex-end; align-items:center; gap:10px; flex-wrap:wrap; margin:0 0 14px; position:relative; z-index:2; }
.route-nav button, .route-nav .button { min-height:38px; padding:9px 13px; font-size:13px; box-shadow:3px 3px 0 rgba(22,19,14,.16); }
.route-nav [data-route-back] { background:#3e372d; }
.route-card { padding:24px; }
.route-actions { margin-top:0; }
.archive-layout { display:flex; gap:20px; align-items:stretch; margin-top:18px; }
.archive-layout .route-card { grid-column:1 / -1; }
.archive-layout > .side-section { min-width:0; display:flex; flex-direction:column; }
.archive-layout > .side-section:first-child { flex:0.8 1 0; }
.archive-layout > .side-section:last-child { flex:1 1 0; }
.archive-layout .history-scroll-window { flex:1; min-height:0; max-height:none; overflow:auto; padding-right:3px; }
.history-corpus-btn { width:max-content; min-height:34px; padding:6px 10px; font-size:12px; background:#dce8f3; color:var(--blue); box-shadow:2px 2px 0 rgba(22,19,14,.18); }
.hero { min-height:310px; display:grid; grid-template-columns:minmax(0, 1fr) 430px; align-items:center; gap:36px; border-bottom:2px solid var(--line); padding:24px 24px 28px; background:linear-gradient(112deg, rgba(255,249,234,.72) 0 58%, rgba(23,63,120,.16) 58% 100%); box-shadow:10px 10px 0 rgba(14,29,52,.10); }
.hero-copy { position:relative; z-index:1; }
.eyebrow { font-family:var(--display); font-size:11px; letter-spacing:0; text-transform:uppercase; color:var(--blue); margin:0 0 10px; }
h1 { font-size:96px; line-height:.92; margin:0 0 18px; letter-spacing:0; font-weight:900; }
h1 span { display:block; }
h2 { font-size:24px; line-height:1.1; margin:0; letter-spacing:0; }
p { margin: 0; }
.lead { max-width:660px; color:#40382d; font-size:22px; line-height:1.45; }
.muted { color: var(--muted); }
.hero-strip { display:flex; flex-wrap:wrap; gap:10px; margin-top:24px; }
.hero-strip span, .hero-strip a, .status-pill { border:1px solid var(--line); background:rgba(255,249,234,.72); padding:8px 12px; font-weight:700; box-shadow:3px 3px 0 rgba(22,19,14,.12); color:var(--ink); text-decoration:none; }
.archive-stage { height:270px; position:relative; display:grid; place-items:center; }
.archive-stage::before { content:""; position:absolute; width:320px; height:220px; border:2px dashed rgba(23,63,120,.34); transform:rotate(-8deg); }
.archive-case { width:310px; height:194px; position:relative; transform:rotate(-2deg); border:2px solid #243247; background:linear-gradient(155deg, #183e72 0 48%, #0f2f59 48% 100%); box-shadow:22px 22px 0 rgba(14,29,52,.18); overflow:hidden; }
.archive-case::before { content:""; position:absolute; left:24px; top:-2px; width:120px; height:42px; background:#c9944a; border:2px solid #243247; border-top:0; }
.archive-case::after { content:""; position:absolute; inset:0; background:linear-gradient(90deg, transparent 0 70%, rgba(255,249,234,.08) 70% 71%, transparent 71% 100%); }
.case-tab { position:absolute; left:38px; top:8px; color:#1b2434; font:900 11px/1 var(--display); z-index:2; }
.case-label { position:absolute; left:34px; right:32px; top:58px; padding:14px 16px; border:2px solid #fff9ea; background:rgba(255,249,234,.93); color:#17130e; display:grid; gap:2px; z-index:2; }
.case-label span { color:var(--blue); font-family:var(--display); font-size:10px; }
.case-label strong { font-size:30px; line-height:1.05; }
.case-label em { color:var(--red); font-style:normal; font-weight:900; font-size:13px; }
.case-index { position:absolute; left:34px; right:34px; bottom:14px; display:grid; grid-template-columns:repeat(3,1fr); gap:6px; z-index:2; }
.case-index span { color:#fff9ea; border:1px solid rgba(255,249,234,.56); padding:6px 4px; text-align:center; font-size:12px; font-weight:900; }
.evidence-sheet { position:absolute; right:32px; top:18px; width:128px; height:156px; transform:rotate(8deg); border:2px solid #243247; background:#fffdf4; box-shadow:9px 9px 0 rgba(22,19,14,.16); padding:18px 14px; display:grid; align-content:start; gap:9px; z-index:3; }
.evidence-sheet span { height:6px; border-bottom:2px solid rgba(23,63,120,.38); }
.evidence-sheet strong { margin-top:10px; color:var(--gold); font-size:24px; line-height:1; }
.scan-ring { position:absolute; right:18px; bottom:22px; width:82px; height:82px; border:4px solid rgba(12,111,99,.92); border-radius:50%; z-index:4; }
.scan-ring::before { content:""; position:absolute; inset:16px; border:2px solid rgba(12,111,99,.72); border-radius:50%; }
.scan-ring::after { content:""; position:absolute; width:48px; height:5px; right:-34px; bottom:4px; background:rgba(12,111,99,.92); transform:rotate(38deg); transform-origin:left center; }
.audit-seal { position:absolute; left:28px; bottom:18px; color:var(--red); border:3px solid var(--red); border-radius:999px; padding:10px 15px; font-size:21px; font-weight:900; transform:rotate(-10deg); background:rgba(255,249,234,.78); z-index:5; }
.desk { display:grid; grid-template-columns:minmax(0, 1fr) 360px; gap:22px; align-items:start; margin-top:24px; }
.command-panel, .side-section, .panel { min-width:0; background:rgba(255,249,234,.82); border:2px solid var(--line); box-shadow:10px 10px 0 var(--shadow); border-radius:4px; overflow-wrap:anywhere; }
.command-panel { padding:24px; position:relative; overflow:hidden; }
.panel { padding:16px; overflow:hidden; }
.command-panel::after { content:""; position:absolute; right:-80px; top:20px; width:190px; height:190px; border:2px dashed rgba(33,79,155,.35); border-radius:50%; transform:rotate(-18deg); }
.panel-head { display:flex; align-items:start; justify-content:space-between; gap:18px; margin-bottom:18px; position:relative; z-index:1; }
.panel-head.compact { margin-bottom:12px; }
label { display:block; font-weight:900; margin-bottom:8px; font-size:15px; }
textarea { width:100%; min-height:150px; resize:vertical; padding:18px; border:2px solid var(--line); border-radius:3px; background:#fffdf4; color:var(--ink); font:700 18px/1.65 var(--serif); box-shadow:inset 0 0 0 1px rgba(22,19,14,.05); position:relative; z-index:1; }
textarea:focus { outline:3px solid rgba(33,79,155,.18); border-color:var(--blue); }
input { width:100%; min-height:48px; padding:12px 14px; border:2px solid var(--line); border-radius:3px; background:#fffdf4; color:var(--ink); font:700 15px/1.35 var(--serif); box-shadow:inset 0 0 0 1px rgba(22,19,14,.05); }
input:focus { outline:3px solid rgba(33,79,155,.18); border-color:var(--blue); }
.config-form { display:grid; gap:14px; position:relative; z-index:1; }
.config-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; }
.config-grid label { margin:0; min-width:0; }
.config-grid label span { display:block; margin-bottom:8px; }
.config-grid .wide { grid-column:1 / -1; }
.config-cookie-input { min-height:118px; font:700 13px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.config-status { display:grid; grid-template-columns:repeat(auto-fit,minmax(170px,1fr)); gap:10px; }
.examples, .actions { display:flex; flex-wrap:wrap; gap:10px; margin-top:14px; position:relative; z-index:1; }
.examples button { border:1px solid var(--line); box-shadow:3px 3px 0 rgba(22,19,14,.14); }
.examples button:nth-child(1) { background:#4e617d; color:#f7f9fc; }
.examples button:nth-child(2) { background:#5c6f88; color:#f7f9fc; }
.examples button:nth-child(3) { background:#6b7f96; color:#f7f9fc; }
.action-strip { margin-top:12px; margin-bottom:4px; }
.cookie-panel { margin-top:16px; padding:16px; border:2px solid var(--line); background:#fffdf4; position:relative; z-index:1; box-shadow:6px 6px 0 rgba(22,19,14,.12); }
.cookie-input { min-height:92px; font:700 13px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.process-rail { display:grid; grid-template-columns:repeat(4, 1fr); gap:0; margin:18px 0 4px; border:2px solid var(--line); background:#f2e8cd; position:relative; z-index:1; }
.process-rail span { padding:10px 8px; text-align:center; font-weight:900; border-right:1px solid var(--line); }
.process-rail span:last-child { border-right:0; }
.agent-run { margin-top:16px; padding:16px; border:2px solid var(--line); background:linear-gradient(135deg, #fffdf4 0%, #eef6f3 100%); position:relative; z-index:1; box-shadow:6px 6px 0 rgba(22,19,14,.12); overflow:hidden; }
.panel-reveal { animation:panelRise .34s ease both; }
.agent-run-body { display:grid; grid-template-columns:minmax(270px,.62fr) minmax(0,1.38fr); gap:14px; align-items:start; }
.agent-completed-rail { min-height:76px; overflow:visible; margin-top:12px; display:grid; gap:8px; align-content:start; padding-right:2px; }
.agent-completed-rail:empty::before { content:"等待第一个 Agent 完成后收纳到这里"; color:var(--muted); border:1px dashed rgba(22,19,14,.36); background:rgba(255,253,244,.64); padding:11px 12px; font-size:13px; }
.agent-completed-chip { min-width:0; min-height:62px; display:grid; grid-template-columns:32px minmax(0,1fr) auto; gap:8px; align-items:center; border:1px solid rgba(22,19,14,.42); background:rgba(232,245,238,.92); padding:8px 9px; box-shadow:3px 3px 0 rgba(22,19,14,.08); }
.agent-completed-chip span { width:26px; height:26px; display:grid; place-items:center; border:1px solid var(--line); background:var(--green); color:#fffdf4; font:900 11px/1 var(--display); }
.agent-completed-chip strong { font-size:12px; line-height:1.2; }
.agent-completed-chip small { color:var(--green); font-weight:900; }
.agent-completed-chip.running { background:#e8f0fb; box-shadow:5px 5px 0 rgba(23,63,120,.16); }
.agent-completed-chip.running span { background:var(--blue); color:#fffdf4; }
.agent-completed-chip.running small { color:var(--blue); }
.agent-completed-chip.warning { background:#fff3d7; }
.agent-completed-chip.warning span { background:var(--gold); color:#17130e; }
.agent-completed-chip.warning small { color:#7a4e06; }
.agent-completed-chip.failed { background:#f8ddd7; }
.agent-completed-chip.failed span { background:var(--red); color:#fffdf4; }
.agent-completed-chip.failed small { color:var(--red); }
.agent-active-card { min-width:0; min-height:220px; border:2px solid var(--line); background:#fffdf4; padding:16px; display:grid; align-content:start; gap:10px; box-shadow:7px 7px 0 rgba(23,63,120,.16); animation:agentPop .24s ease both; overflow:hidden; }
.agent-active-card.failed { background:#f8ddd7; box-shadow:7px 7px 0 rgba(188,52,43,.16); }
.agent-card-top { display:flex; justify-content:space-between; align-items:center; gap:12px; }
.agent-step-index { width:40px; height:40px; display:grid; place-items:center; border:2px solid var(--line); background:var(--blue); color:#fffdf4; font:900 13px/1 var(--display); }
.agent-state-badge { border:1px solid var(--line); background:#dce8f3; color:var(--blue); padding:6px 10px; font-size:12px; font-weight:900; white-space:nowrap; }
.agent-active-card.failed .agent-state-badge { background:#f3d6cf; color:var(--red); }
.agent-active-card h3 { margin:0; font-size:26px; line-height:1.15; }
.agent-speech { padding:10px 12px; border-left:5px solid var(--blue); background:#eef4fb; color:#203047; font-size:16px; line-height:1.42; font-weight:900; }
.agent-active-card.failed .agent-speech { border-left-color:var(--red); background:#f7ebe7; color:#6d1c16; }
.agent-problem { color:var(--muted); line-height:1.5; font-size:14px; }
.agent-thinking { list-style:none; padding:0; margin:0; display:grid; gap:6px; min-width:0; }
.agent-thinking li { min-width:0; border-left:3px solid rgba(23,63,120,.42); background:rgba(255,253,244,.74); padding:7px 10px; color:#40382d; font-size:14px; line-height:1.42; display:grid; gap:6px; overflow-wrap:anywhere; }
.agent-thinking li.current { border-left-color:var(--green); color:#102d55; font-weight:900; }
.agent-thinking li.done { border-left-color:var(--green); background:rgba(232,245,238,.86); color:#264338; }
.agent-thinking-row { display:flex; align-items:center; gap:8px; min-width:0; }
.agent-thinking-text { flex:1; min-width:0; overflow-wrap:anywhere; }
.agent-thinking-check { width:18px; height:18px; display:grid; place-items:center; border:1px solid var(--green); color:#fffdf4; background:var(--green); border-radius:50%; font-size:12px; font-weight:900; line-height:1; transform:scale(.72); opacity:0; transition:opacity .18s ease, transform .18s ease; }
.agent-thinking li.done .agent-thinking-check { opacity:1; transform:scale(1); }
.agent-thinking li.just-done .agent-thinking-check { animation:checkPop .28s ease both; }
@keyframes checkPop { 0% { transform:scale(.55); } 62% { transform:scale(1.15); } 100% { transform:scale(1); } }
.agent-task-progress { height:3px; background:rgba(23,63,120,.16); overflow:hidden; }
.agent-task-progress span { display:block; height:100%; width:0; background:linear-gradient(90deg, var(--green), var(--gold)); transition:width .12s linear; }
.fold-text, .compact-details { min-width:0; }
.fold-text summary, .compact-details summary, .collapsible-panel > summary { cursor:pointer; color:var(--blue); font-weight:900; overflow-wrap:anywhere; }
.collapsible-panel > summary { list-style:none; display:flex; align-items:center; gap:8px; font-size:22px; line-height:1.2; }
.collapsible-panel > summary::-webkit-details-marker { display:none; }
.collapsible-panel > summary::before { content:"▸"; font-size:16px; line-height:1; color:var(--blue); transform-origin:center; transition:transform .18s ease; }
.collapsible-panel[open] > summary::before { transform:rotate(90deg); }
.collapsible-panel > .collapsible-body { margin-top:12px; display:grid; gap:12px; }
.agent-mini-bar { height:14px; border:1px solid var(--line); background:#eadfbe; overflow:hidden; }
.agent-mini-bar span { display:block; height:100%; width:0; background:linear-gradient(90deg, var(--green), var(--blue)); transition:width .22s steps(2,end); }
.agent-meta-line { color:var(--blue); font-weight:900; font-size:13px; }
@keyframes agentPop { from { opacity:0; transform:translateY(8px); } to { opacity:1; transform:translateY(0); } }
@keyframes panelRise { from { opacity:0; transform:translateY(10px); } to { opacity:1; transform:translateY(0); } }
.mission-head { display:flex; justify-content:space-between; gap:14px; align-items:start; margin-bottom:16px; }
.mission-track { display:grid; grid-template-columns:repeat(5, minmax(0,1fr)); gap:10px; position:relative; z-index:1; }
.mission-node { min-width:0; min-height:116px; border:2px solid var(--line); background:#fffdf4; padding:12px; display:grid; align-content:start; gap:7px; box-shadow:4px 4px 0 rgba(22,19,14,.12); transition:transform .2s ease, background .2s ease, box-shadow .2s ease; }
.mission-node span { width:30px; height:30px; display:grid; place-items:center; border:1px solid var(--line); background:#efe3c4; font:900 12px/1 var(--display); }
.mission-node strong { font-size:15px; line-height:1.25; }
.mission-node small { color:var(--muted); line-height:1.35; }
.mission-node em { color:var(--blue); font-style:normal; font-weight:900; font-size:12px; overflow-wrap:anywhere; }
.mission-node.running { background:#e8f0fb; transform:translate(-1px,-2px); box-shadow:6px 6px 0 rgba(23,63,120,.18); }
.mission-node.running span { background:var(--blue); color:#fffdf4; }
.mission-node.done { background:#e8f5ee; }
.mission-node.done span { background:var(--green); color:#fffdf4; }
.mission-node.warning { background:#fff3d7; }
.mission-node.warning span { background:var(--gold); color:#17130e; }
.mission-node.failed { background:#f8ddd7; }
.mission-node.failed span { background:var(--red); color:#fffdf4; }
.mission-log { margin-top:12px; border-left:4px solid var(--blue); background:rgba(255,253,244,.72); padding:10px 12px; color:#40382d; font-size:14px; line-height:1.45; }
button, .button { border:2px solid var(--line); border-radius:3px; padding:12px 17px; background:var(--green); color:#fffdf4; cursor:pointer; font:900 15px/1 var(--serif); text-decoration:none; display:inline-flex; align-items:center; justify-content:center; min-height:44px; box-shadow:4px 4px 0 rgba(22,19,14,.18); transition:transform .16s ease, box-shadow .16s ease, background .16s ease; }
button:hover, .button:hover { transform:translate(-2px,-2px); box-shadow:6px 6px 0 rgba(22,19,14,.18); }
button:disabled { cursor:wait; opacity:.62; transform:none; }
button[data-report-ready="false"] { cursor:not-allowed; background:#6f6a60; }
button.secondary, .button.secondary { background:var(--blue); }
button.ghost { background:#3e372d; }
.progress { margin-top:18px; padding:16px; background:#fffdf4; border:2px solid var(--line); position:relative; z-index:1; }
.bar { height:12px; background:#e6d8b8; border:1px solid var(--line); overflow:hidden; }
.bar span { display:block; height:100%; width:42%; background:repeating-linear-gradient(90deg, var(--blue) 0 14px, var(--gold) 14px 28px); animation:load 1s infinite linear; }
@keyframes load { from { transform:translateX(-100%); } to { transform:translateX(250%); } }
.result { margin-top:16px; display:grid; gap:14px; min-width:0; }
.cards { display:grid; grid-template-columns:repeat(4, minmax(0,1fr)); gap:10px; }
.card { min-width:0; border:2px solid var(--line); padding:13px; background:#fffdf4; min-height:82px; overflow-wrap:anywhere; }
.card strong { display:block; font-size:24px; line-height:1.15; overflow-wrap:anywhere; }
.intent-summary-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(170px,1fr)); gap:10px; }
.fact-card { min-width:0; border:1px solid rgba(22,19,14,.28); padding:12px; background:#fffdf4; border-radius:4px; overflow-wrap:anywhere; }
.fact-card span, .schedule-fact span { display:block; color:var(--muted); font-size:12px; font-weight:900; margin-bottom:5px; }
.fact-card strong { display:block; font-size:18px; line-height:1.32; overflow-wrap:anywhere; }
.schedule-preview, .schedule-receipt { min-width:0; display:grid; gap:12px; border:2px solid var(--line); border-left-width:7px; padding:16px; background:rgba(255,253,244,.92); box-shadow:10px 10px 0 var(--shadow); border-radius:4px; overflow-wrap:anywhere; }
.schedule-preview.ready, .schedule-receipt { border-left-color:var(--green); }
.schedule-preview.idle { border-left-color:var(--gold); }
.schedule-head { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; min-width:0; }
.schedule-head > div { min-width:0; }
.schedule-head h2 { margin:2px 0 0; font-size:24px; line-height:1.15; }
.schedule-receipt h3 { margin:0; font-size:20px; line-height:1.25; }
.schedule-facts { display:grid; grid-template-columns:repeat(auto-fit,minmax(175px,1fr)); gap:10px; }
.schedule-fact { min-width:0; border:1px solid rgba(22,19,14,.22); padding:10px 11px; background:#fff8df; border-radius:4px; overflow-wrap:anywhere; }
.schedule-fact.wide { grid-column:span 2; }
.schedule-fact strong { display:block; font-size:15px; line-height:1.35; overflow-wrap:anywhere; }
.schedule-preview-actions { margin-top:2px; }
.source-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(220px,1fr)); gap:10px; }
.source { min-width:0; border:2px solid var(--line); padding:13px; background:#fffdf4; overflow-wrap:anywhere; }
.source h3 { margin:8px 0 8px; font-size:18px; line-height:1.2; }
.source.success { box-shadow:inset 6px 0 0 var(--green); }
.source.failed { box-shadow:inset 6px 0 0 var(--red); }
.source.empty, .source.login-needed, .source.warning { box-shadow:inset 6px 0 0 var(--gold); }
.badge { display:inline-block; border:1px solid var(--line); padding:4px 9px; font-size:12px; font-weight:900; background:#f2e8cd; }
.success .badge { background:#dcefe5; color:var(--green); }
.failed .badge { background:#f3d6cf; color:var(--red); }
.empty .badge, .login-needed .badge { background:#f8e5b9; color:#7a4e06; }
.table-scroll { width:100%; max-height:360px; overflow:auto; border:1px solid var(--line); background:#fffdf4; }
.table-scroll table { border:0; min-width:720px; }
table { width:100%; border-collapse:collapse; table-layout:fixed; font-size:14px; background:#fffdf4; }
th, td { border:1px solid var(--line); padding:10px 8px; text-align:left; vertical-align:top; overflow-wrap:anywhere; word-break:break-word; }
th { color:#1f1a12; background:#eadfbe; }
.side-board { display:grid; gap:18px; }
.side-section { padding:18px; background:linear-gradient(145deg, #173f78, #102d55); color:#fff9ea; box-shadow:10px 10px 0 rgba(14,29,52,.25); }
.side-section .eyebrow { color:#f0c36c; }
.side-section .list li, .side-section .history-list li { border-bottom:1px solid rgba(255,249,234,.24); }
.side-section .list a, .side-section .history-list a { color:#fff9ea; }
.side-section .list span, .side-section .history-list span { color:#d7e2ed; }
.list, .history-list { list-style:none; padding:0; margin:0; display:grid; gap:10px; min-width:0; }
.list li, .history-list li { min-width:0; display:grid; gap:4px; padding-bottom:10px; border-bottom:1px solid rgba(22,19,14,.25); }
.task-list { max-height:260px; overflow-y:auto; overflow-x:hidden; padding-right:4px; }
.task-list li { padding:12px 0 14px; }
.task-item-row { display:grid; grid-template-columns:58px minmax(0,1fr); align-items:start; gap:12px; }
.task-item-body { min-width:0; display:grid; gap:7px; }
.task-title-row { display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:start; gap:8px; }
.task-item-body strong { display:block; font-size:16px; line-height:1.42; font-weight:800; overflow-wrap:anywhere; }
.task-list span { display:block; font-size:12px; color:#d6e1eb; line-height:1.25; }
.task-state-pill { white-space:nowrap; border:1px solid rgba(255,249,234,.35); padding:3px 6px; color:#fff9ea !important; background:rgba(255,249,234,.08); }
.task-status-line { color:#fff9ea !important; font-weight:900; }
.task-success .task-status-line { color:#b8f0d3 !important; }
.task-failed .task-status-line, .task-invalid .task-status-line { color:#ffd1c8 !important; }
.schedule-overview { display:grid; gap:10px; margin:12px 0 14px; padding:12px; border:1px solid rgba(255,249,234,.34); background:rgba(255,249,234,.08); }
.schedule-overview-head { display:flex; align-items:center; justify-content:space-between; gap:10px; }
.schedule-overview-head strong { color:#f0c36c; font-size:16px; line-height:1.2; }
.schedule-overview-head span { color:#d6e1eb; font-size:12px; font-weight:900; white-space:nowrap; }
.schedule-overview-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:6px; }
.schedule-overview-grid span { min-width:0; border:1px solid rgba(255,249,234,.18); padding:7px; background:rgba(214,229,245,.08); }
.schedule-overview-grid span.wide { grid-column:1 / -1; }
.schedule-overview-grid em { display:block; font-style:normal; font-size:10px; color:#9fb5c8; margin-bottom:3px; }
.schedule-overview-grid b { display:block; min-width:0; color:#f7fbff; font-size:16px; line-height:1.25; overflow-wrap:anywhere; }
.task-meta-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px; }
.task-meta-grid span { min-width:0; border:1px solid rgba(255,249,234,.18); padding:6px; background:rgba(214,229,245,.08); }
.task-meta-grid em { display:block; font-style:normal; font-size:10px; color:#9fb5c8; margin-bottom:3px; }
.task-meta-grid b { display:block; min-width:0; color:#f7fbff; font-size:12px; line-height:1.25; overflow-wrap:anywhere; }
.schedule-fact.wide { grid-column:1 / -1; }
.task-cancel-btn { width:58px; min-height:36px; padding:0 8px; border:1px solid rgba(255,249,234,.42); background:rgba(214,229,245,.14); color:#f7fbff; box-shadow:none; font:800 11px/1 var(--serif); }
.task-cancel-btn:hover { transform:none; box-shadow:none; background:rgba(214,229,245,.24); }
.list a, .history-list a { color:var(--blue); font-weight:900; text-decoration:none; overflow-wrap:anywhere; }
.list span, .history-list span { color:var(--muted); font-size:13px; overflow-wrap:anywhere; }
.history-scroll-window { max-height:220px; overflow:auto; padding-right:3px; }
.compact-text { overflow-wrap:anywhere; }
.fold-text p { margin-top:8px; color:var(--muted); line-height:1.5; white-space:pre-wrap; }
.ask-panel { display:grid; gap:12px; }
.ask-input { min-height:92px; font-size:15px; line-height:1.55; }
.result-answer { display:grid; gap:12px; min-width:0; }
.result-answer h3 { margin:2px 0 0; font-size:18px; line-height:1.2; }
.back { display:inline-block; margin-bottom:14px; color:var(--blue); font-weight:900; }
pre { background:#111827; color:#e5e7eb; padding:16px; border-radius:8px; overflow:auto; white-space:pre-wrap; }
@media (max-width: 1040px) { .hero, .desk { grid-template-columns:1fr; } .archive-stage { display:none; } .cards { grid-template-columns:repeat(2,1fr); } .mission-track { grid-template-columns:repeat(2,minmax(0,1fr)); } .agent-run-body { grid-template-columns:1fr; } h1 { font-size:72px; } }
@media (max-width: 1040px) { .archive-layout { display:grid; grid-template-columns:1fr; } .archive-layout .history-scroll-window { min-height:0; max-height:260px; } }
@media (max-width: 620px) { .workspace { padding:18px 12px 38px; } h1 { font-size:44px; } .lead { font-size:18px; } .cards, .process-rail, .mission-track, .schedule-facts, .task-meta-grid, .schedule-overview-grid, .config-grid { grid-template-columns:1fr; } .schedule-fact.wide, .schedule-overview-grid span.wide, .config-grid .wide { grid-column:auto; } .task-title-row { grid-template-columns:1fr; } .mission-head { display:grid; } .agent-active-card h3 { font-size:22px; } .process-rail span { border-right:0; border-bottom:1px solid var(--line); } .process-rail span:last-child { border-bottom:0; } }
"""


def _js() -> str:
    return """
const query = document.querySelector('#query');
const result = document.querySelector('#result');
const views = Array.from(document.querySelectorAll('[data-view]'));
const progress = document.querySelector('#progress');
const runBtn = document.querySelector('#runBtn');
const parseBtn = document.querySelector('#parseBtn');
const scheduleBtn = document.querySelector('#scheduleBtn');
const healthBtn = document.querySelector('#healthBtn');
const environmentConfigBtn = document.querySelector('#environmentConfigBtn');
const doctorHealthBtn = document.querySelector('#doctorHealthBtn');
const scheduleList = document.querySelector('#scheduleList');
const scheduleOverview = document.querySelector('#scheduleOverview');
const agentRunConsole = document.querySelector('#agentRunConsole');
const agentCompletedRail = document.querySelector('#agentCompletedRail');
const agentActiveCard = document.querySelector('#agentActiveCard');
const agentRunLog = document.querySelector('#agentRunLog');
const confirmResult = document.querySelector('#confirmResult');
const startWordBtn = document.querySelector('#startWordBtn');
const viewReportBtn = document.querySelector('#viewReportBtn');
const reportResult = document.querySelector('#reportResult');
const corpusResult = document.querySelector('#corpusResult');
const doctorResult = document.querySelector('#doctorResult');
const environmentConfigForm = document.querySelector('#environmentConfigForm');
const environmentConfigResult = document.querySelector('#environmentConfigResult');
const llmBaseUrl = document.querySelector('#llmBaseUrl');
const llmModel = document.querySelector('#llmModel');
const llmApiKey = document.querySelector('#llmApiKey');
const jianyuCookie = document.querySelector('#jianyuCookie');
const refreshEnvironmentConfigBtn = document.querySelector('#refreshEnvironmentConfigBtn');
const STORAGE_KEYS = {
  query: 'bidUi.v1.query',
  intent: 'bidUi.v1.intentPayload',
  run: 'bidUi.v1.runPayload',
  rawTextDir: 'bidUi.v1.activeRawTextDir',
  reportReady: 'bidUi.v1.reportReady',
};
let parsedQueryKey = '';
let uiBusy = false;
let intentPayload = readJson(STORAGE_KEYS.intent);
let runPayload = readJson(STORAGE_KEYS.run);
let reportReady = Boolean(runPayload && sessionStorage.getItem(STORAGE_KEYS.reportReady) === 'true');
let agentRunState = null;
let routeHistory = [];
let activeRoute = '';
let suppressRouteHistory = false;

document.querySelectorAll('[data-example]').forEach((btn) => {
  btn.addEventListener('click', () => {
    query.value = btn.dataset.example;
    persistQuery();
    markIntentDirty();
  });
});
query.value = sessionStorage.getItem(STORAGE_KEYS.query) || query.value;
if (intentPayload && sessionStorage.getItem(STORAGE_KEYS.query) === currentQueryKey()) {
  parsedQueryKey = currentQueryKey();
}
query.addEventListener('input', () => {
  persistQuery();
  markIntentDirty();
});
window.addEventListener('hashchange', renderRoute);
if (!location.hash) {
  navigateTo('home', { replace: true });
} else {
  renderRoute();
}
updateActionState();

async function postForm(url) {
  const form = new FormData();
  form.append('query', query.value.trim());
  const response = await fetch(url, { method: 'POST', body: form });
  if (!response.ok) throw new Error(await response.text());
  return response.json();
}

async function fetchTasks() {
  const response = await fetch('/api/tasks');
  if (!response.ok) throw new Error(await response.text());
  const payload = await response.json();
  return payload.tasks || [];
}

parseBtn.addEventListener('click', async () => {
  const queryKey = currentQueryKey();
  if (!queryKey) {
    showResult('<div class="source failed"><span class="badge">提示</span><p>请先输入一句自然语言需求。</p></div>');
    return;
  }
  setBusy(true, '正在解析意图...');
  try {
    const payload = await postForm('/api/parse');
    if (currentQueryKey() === queryKey) {
      parsedQueryKey = queryKey;
      intentPayload = payload;
      storeJson(STORAGE_KEYS.intent, payload);
      sessionStorage.removeItem(STORAGE_KEYS.run);
      sessionStorage.removeItem(STORAGE_KEYS.rawTextDir);
      sessionStorage.removeItem(STORAGE_KEYS.reportReady);
      runPayload = null;
      setReportReady(false);
    }
    showResult(renderIntent(payload));
  } catch (error) {
    parsedQueryKey = '';
    intentPayload = null;
    sessionStorage.removeItem(STORAGE_KEYS.intent);
    showError(error);
  } finally {
    setBusy(false);
  }
});

runBtn.addEventListener('click', () => {
  if (!canGenerateWord()) {
    showResult('<div class="source warning"><span class="badge">先解析</span><p>请先点击“解析意图”，确认任务条件后再生成 Word。</p></div>');
    updateActionState();
    return;
  }
  renderConfirmView();
  navigateTo('confirm');
});

startWordBtn.addEventListener('click', startConfirmedRun);
viewReportBtn.addEventListener('click', () => {
  if (!canViewReport()) {
    agentRunLog.textContent = 'Word 成稿 Agent 跑到 100% 后才能查看报告。';
    setReportReady(false, { show: true });
    return;
  }
  navigateTo('report');
});

async function startConfirmedRun() {
  if (!canGenerateWord()) {
    showResult('<div class="source warning"><span class="badge">先解析</span><p>请回到首页完成意图解析后再生成 Word。</p></div>');
    navigateTo('home');
    updateActionState();
    return;
  }
  sessionStorage.removeItem(STORAGE_KEYS.run);
  sessionStorage.removeItem(STORAGE_KEYS.rawTextDir);
  sessionStorage.removeItem(STORAGE_KEYS.reportReady);
  runPayload = null;
  setReportReady(false, { show: true });
  navigateTo('agent');
  setBusy(true, '', { showProgress: false });
  startAgentRun();
  try {
    const payloadPromise = postForm('/api/run');
    const payload = await payloadPromise;
    fastForwardAgentRun();
    await completeAgentRun(payload);
    runPayload = payload;
    storeJson(STORAGE_KEYS.run, payload);
    if (payload.raw_text_dir) sessionStorage.setItem(STORAGE_KEYS.rawTextDir, payload.raw_text_dir);
    setReportReady(true);
  } catch (error) {
    failAgentRun(error);
  } finally {
    setBusy(false);
  }
}

scheduleBtn.addEventListener('click', () => {
  createScheduleFromCurrentQuery();
});

async function createScheduleFromCurrentQuery() {
  const queryKey = currentQueryKey();
  if (!queryKey) {
    showResult('<div class="source failed"><span class="badge">提示</span><p>请先输入一句自然语言需求。</p></div>');
    return;
  }
  setBusy(true, '正在解析定时语义...');
  try {
    const parsed = await postForm('/api/parse');
    if (currentQueryKey() === queryKey) {
      parsedQueryKey = queryKey;
      intentPayload = parsed;
      storeJson(STORAGE_KEYS.intent, parsed);
      sessionStorage.removeItem(STORAGE_KEYS.run);
      sessionStorage.removeItem(STORAGE_KEYS.rawTextDir);
      sessionStorage.removeItem(STORAGE_KEYS.reportReady);
      runPayload = null;
      setReportReady(false);
    }
    if (!parsed.is_scheduled) {
      showResult(`<div class="source warning"><span class="badge">未创建</span><p>该问题没有定时频率或未来发送时间，请点击立即运行。</p>${renderIntent(parsed)}</div>`);
      return;
    }
    setBusy(true, '正在创建定时任务...');
    const payload = await postForm('/api/schedule');
    showResult(renderScheduleSuccess(payload));
    await refreshTaskList();
    navigateTo('archive');
  } catch (error) {
    showError(error);
  } finally {
    setBusy(false);
  }
}

if (scheduleList) {
  scheduleList.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-task-cancel]');
    if (!button) return;
    const taskId = (button.dataset.taskId || '').trim();
    if (!taskId) return;
    if (!confirm('确定取消这个定时任务吗？')) return;
    setBusy(true, '正在取消定时任务...', { showProgress: false });
    try {
      const form = new FormData();
      form.append('task_id', taskId);
      const response = await fetch('/api/schedule/cancel', { method: 'POST', body: form });
      if (!response.ok) throw new Error(await response.text());
      const payload = await response.json();
      showResult(`<div class="card"><strong>定时任务状态</strong><p class="muted">${escapeHtml(payload.message)}</p><p>任务ID：${escapeHtml(payload.task_id)}</p></div>`);
      await refreshTaskList();
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  });
}

healthBtn.addEventListener('click', async () => {
  navigateTo('doctor');
  await runHealthCheck('/api/health?source_smoke=true');
});

if (doctorHealthBtn) {
  doctorHealthBtn.addEventListener('click', () => runHealthCheck('/api/health?source_smoke=true'));
}

if (environmentConfigBtn) {
  environmentConfigBtn.addEventListener('click', () => navigateTo('config'));
}

if (refreshEnvironmentConfigBtn) {
  refreshEnvironmentConfigBtn.addEventListener('click', () => loadEnvironmentConfig({ force: true }));
}

if (environmentConfigForm) {
  environmentConfigForm.addEventListener('submit', saveEnvironmentConfig);
}

async function runHealthCheck(url = '/api/health?source_smoke=true') {
  setBusy(true, '正在检查依赖、模型和真实来源状态...');
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(await response.text());
    const payload = await response.json();
    showDoctorResult(renderHealth(payload));
  } catch (error) {
    showDoctorResult(`<div class="source failed"><span class="badge">失败</span>${renderExpandableText('失败原因', error.message || String(error), 110)}</div>`);
  } finally {
    setBusy(false);
  }
}

async function loadEnvironmentConfig(options = {}) {
  if (!environmentConfigResult) return;
  if (!options.force && environmentConfigResult.dataset.loaded === 'true') return;
  environmentConfigResult.innerHTML = '<p class="muted">正在读取本地环境配置...</p>';
  try {
    const response = await fetch('/api/config/environment');
    if (!response.ok) throw new Error(await response.text());
    const payload = await response.json();
    fillEnvironmentForm(payload);
    renderEnvironmentConfig(payload);
  } catch (error) {
    environmentConfigResult.innerHTML = `<div class="source failed"><span class="badge">失败</span>${renderExpandableText('失败原因', error.message || String(error), 110)}</div>`;
  }
}

async function saveEnvironmentConfig(event) {
  event.preventDefault();
  setBusy(true, '正在导入环境配置...', { showProgress: false });
  try {
    const form = new FormData(environmentConfigForm);
    const response = await fetch('/api/config/environment', { method: 'POST', body: form });
    if (!response.ok) throw new Error(await response.text());
    const payload = await response.json();
    if (llmApiKey) llmApiKey.value = '';
    if (jianyuCookie) jianyuCookie.value = '';
    fillEnvironmentForm(payload);
    renderEnvironmentConfig(payload, '配置已导入');
  } catch (error) {
    environmentConfigResult.innerHTML = `<div class="source failed"><span class="badge">失败</span>${renderExpandableText('失败原因', error.message || String(error), 110)}</div>`;
  } finally {
    setBusy(false);
  }
}

function fillEnvironmentForm(payload) {
  const llm = payload.llm || {};
  if (llmBaseUrl) llmBaseUrl.value = llm.base_url || '';
  if (llmModel) llmModel.value = llm.model || '';
}

function renderEnvironmentConfig(payload, notice = '') {
  if (!environmentConfigResult) return;
  const llm = payload.llm || {};
  const cookie = payload.cookies && payload.cookies.jianyu360 ? payload.cookies.jianyu360 : {};
  const models = (llm.recommended_models || []).slice(0, 6).map((item) => `<span>${escapeHtml(item)}</span>`).join('');
  environmentConfigResult.dataset.loaded = 'true';
  environmentConfigResult.innerHTML = `${notice ? `<div class="source success"><span class="badge">完成</span><p>${escapeHtml(notice)}</p></div>` : ''}
  <div class="config-status">
    ${metric('模型 URL', llm.base_url || '')}
    ${metric('模型名称', llm.model || '')}
    ${metric('API Key', llm.api_key_configured ? '已配置' : '未配置')}
    ${metric('本地 Cookie', cookie.configured ? '已配置' : '未配置')}
  </div>
  <div class="panel">
    <h2>推荐模型</h2>
    <div class="hero-strip">${models}</div>
  </div>`;
}

result.addEventListener('click', handleCorpusAsk);
document.addEventListener('click', async (event) => {
  const backButton = event.target.closest('[data-route-back]');
  if (backButton) {
    event.preventDefault();
    goBackRoute();
    return;
  }
  const homeButton = event.target.closest('[data-route-home]');
  if (homeButton) {
    event.preventDefault();
    navigateTo('home');
    return;
  }
  const scheduleCreateButton = event.target.closest('[data-create-schedule]');
  if (scheduleCreateButton) {
    event.preventDefault();
    await createScheduleFromCurrentQuery();
    return;
  }
  const historyButton = event.target.closest('[data-history-corpus]');
  if (historyButton) {
    const rawDir = deriveRawTextDirFromDownload(historyButton.dataset.fileName || historyButton.dataset.downloadUrl || '');
    sessionStorage.setItem(STORAGE_KEYS.rawTextDir, rawDir);
    navigateTo('corpus');
    return;
  }
  await handleCorpusAsk(event);
});

async function handleCorpusAsk(event) {
  const button = event.target.closest('[data-ask-corpus]');
  if (!button) return;
  const panel = button.closest('[data-corpus-panel]');
  const questionBox = panel.querySelector('[data-corpus-question]');
  const answerBox = panel.querySelector('[data-corpus-answer]');
  const question = questionBox.value.trim();
  if (!question) {
    answerBox.innerHTML = '<p class="muted">请输入要追问的问题。</p>';
    return;
  }
  button.disabled = true;
  answerBox.innerHTML = '<p class="muted">正在基于原文语料生成回答...</p>';
  try {
    const form = new FormData();
    form.append('raw_text_dir', button.dataset.rawTextDir || '');
    form.append('question', question);
    const response = await fetch('/api/ask', { method: 'POST', body: form });
    if (!response.ok) throw new Error(await response.text());
    answerBox.innerHTML = renderCorpusAnswer(await response.json());
  } catch (error) {
    answerBox.innerHTML = `<div class="source failed"><span class="badge">失败</span>${renderExpandableText('失败原因', error.message || String(error), 110)}</div>`;
  } finally {
    button.disabled = false;
  }
}

function currentRoute() {
  const route = location.hash.replace(/^#\\/?/, '') || 'home';
  return ['home', 'confirm', 'agent', 'report', 'corpus', 'archive', 'config', 'doctor'].includes(route) ? route : 'home';
}

function navigateTo(route) {
  const options = arguments[1] || {};
  const target = `#/${route}`;
  if (options.replace) {
    history.replaceState(null, '', target);
    renderRoute();
    return;
  }
  if (location.hash === target) {
    renderRoute();
    return;
  }
  location.hash = target;
}

function goBackRoute() {
  const previousRoute = routeHistory.pop();
  if (previousRoute && previousRoute !== currentRoute()) {
    suppressRouteHistory = true;
    navigateTo(previousRoute);
    return;
  }
  navigateTo('home');
}

function renderRoute() {
  const route = currentRoute();
  if (!suppressRouteHistory && activeRoute && activeRoute !== route) {
    routeHistory.push(activeRoute);
  }
  suppressRouteHistory = false;
  activeRoute = route;
  document.body.dataset.route = route;
  views.forEach((view) => view.classList.toggle('active', view.dataset.view === route));
  if (route === 'confirm') renderConfirmView();
  if (route === 'agent') renderAgentRoute();
  if (route === 'report') renderReportView();
  if (route === 'corpus') renderCorpusView();
  if (route === 'archive') renderArchiveView();
  if (route === 'config') renderConfigView();
  if (route === 'doctor') renderDoctorView();
  updateActionState();
}

function renderConfirmView() {
  if (!confirmResult) return;
  const payload = intentPayload || readJson(STORAGE_KEYS.intent);
  if (!payload || !canGenerateWord()) {
    confirmResult.innerHTML = '<div class="source warning"><span class="badge">等待解析</span><p>请先回到首页解析意图，再确认生成 Word。</p></div>';
    return;
  }
  confirmResult.innerHTML = renderIntent(payload);
}

function renderAgentRoute() {
  if (agentRunState) {
    setReportReady(reportReady, { show: true });
    return;
  }
  const savedRun = runPayload || readJson(STORAGE_KEYS.run);
  if (savedRun && reportReady) {
    agentRunConsole.hidden = false;
    agentCompletedRail.innerHTML = '';
    agentActiveCard.innerHTML = '<p class="agent-speech">上一次 Agent 接力已完成，可以直接查看报告。</p>';
    agentRunLog.textContent = '已读取最近一次生成结果。';
    setReportReady(true);
    return;
  }
  if (savedRun) {
    agentRunConsole.hidden = false;
    agentCompletedRail.innerHTML = '';
    agentActiveCard.innerHTML = '<p class="agent-speech">Word 成稿 Agent 还没有跑到 100%，报告入口会继续锁定。</p>';
    agentRunLog.textContent = '等待 Word 成稿 Agent 完成后才能查看报告。';
    setReportReady(false, { show: true });
    return;
  }
  agentRunConsole.hidden = false;
  agentCompletedRail.innerHTML = '';
  agentActiveCard.innerHTML = '<p class="agent-speech">请从确认页点击“前往生成 Word”启动 Agent 接力。</p>';
  agentRunLog.textContent = '等待确认生成。';
  setReportReady(false, { show: true });
}

function renderReportView() {
  if (!reportResult) return;
  const payload = runPayload || readJson(STORAGE_KEYS.run);
  if (!payload || !reportReady) {
    reportResult.innerHTML = '<div class="source warning"><span class="badge">暂无报告</span><p>请先等待 Word 成稿 Agent 跑到 100%，再查看生成报告。</p></div>';
    return;
  }
  runPayload = payload;
  reportResult.innerHTML = renderRun(payload);
}

function renderCorpusView() {
  if (!corpusResult) return;
  const payload = runPayload || readJson(STORAGE_KEYS.run) || {};
  const rawTextDir = sessionStorage.getItem(STORAGE_KEYS.rawTextDir) || payload.raw_text_dir || '';
  if (!rawTextDir) {
    corpusResult.innerHTML = '<div class="source warning"><span class="badge">暂无原文</span><p>请先生成报告，或从档案页选择一个历史 Word 的“问原文”。</p></div>';
    return;
  }
  payload.raw_text_dir = rawTextDir;
  corpusResult.innerHTML = renderCorpusPanel(payload);
}

function renderArchiveView() {
  refreshTaskList();
}

function renderConfigView() {
  loadEnvironmentConfig();
}

function renderDoctorView() {
  if (!doctorResult || doctorResult.innerHTML.trim()) return;
  doctorResult.innerHTML = '<p class="muted">点击“运行体检”检查模型、依赖、登录态 Cookie 和真实来源状态。</p>';
}

function showDoctorResult(markup) {
  if (!doctorResult) return;
  doctorResult.classList.remove('panel-reveal');
  doctorResult.innerHTML = markup;
  requestAnimationFrame(() => doctorResult.classList.add('panel-reveal'));
}

function setBusy(isBusy, text, options = {}) {
  uiBusy = isBusy;
  const showProgress = options.showProgress !== false;
  progress.hidden = !(isBusy && showProgress);
  progress.querySelector('p').textContent = text || '';
  updateActionState();
}

function currentQueryKey() {
  return query.value.trim();
}

function persistQuery() {
  sessionStorage.setItem(STORAGE_KEYS.query, currentQueryKey());
}

function canGenerateWord() {
  return Boolean(parsedQueryKey && parsedQueryKey === currentQueryKey());
}

function canViewReport() {
  return Boolean(reportReady && (runPayload || readJson(STORAGE_KEYS.run)));
}

function setReportReady(value) {
  const options = arguments[1] || {};
  reportReady = Boolean(value);
  if (reportReady) {
    sessionStorage.setItem(STORAGE_KEYS.reportReady, 'true');
  } else {
    sessionStorage.setItem(STORAGE_KEYS.reportReady, 'false');
  }
  if (!viewReportBtn) return;
  const shouldShow = Boolean(options.show || reportReady);
  viewReportBtn.hidden = !shouldShow;
  viewReportBtn.disabled = !reportReady;
  viewReportBtn.dataset.reportReady = reportReady ? 'true' : 'false';
  viewReportBtn.title = reportReady ? '查看生成报告' : 'Word 成稿 Agent 跑到 100% 后才能查看报告。';
  const label = viewReportBtn.querySelector('span');
  if (label) label.textContent = reportReady ? '查看生成报告' : '等待成稿完成';
}

function markIntentDirty() {
  parsedQueryKey = '';
  intentPayload = null;
  runPayload = null;
  sessionStorage.removeItem(STORAGE_KEYS.intent);
  sessionStorage.removeItem(STORAGE_KEYS.run);
  sessionStorage.removeItem(STORAGE_KEYS.rawTextDir);
  sessionStorage.removeItem(STORAGE_KEYS.reportReady);
  setReportReady(false);
  updateActionState();
}

function updateActionState() {
  const canRun = canGenerateWord();
  runBtn.disabled = uiBusy || !canRun;
  runBtn.title = canRun ? '开始抓取并生成 Word' : '请先解析意图';
  parseBtn.disabled = uiBusy;
  scheduleBtn.disabled = uiBusy;
  healthBtn.disabled = uiBusy;
  if (environmentConfigBtn) environmentConfigBtn.disabled = uiBusy;
  if (doctorHealthBtn) doctorHealthBtn.disabled = uiBusy;
  if (refreshEnvironmentConfigBtn) refreshEnvironmentConfigBtn.disabled = uiBusy;
  const saveEnvironmentConfigBtn = document.querySelector('#saveEnvironmentConfigBtn');
  if (saveEnvironmentConfigBtn) saveEnvironmentConfigBtn.disabled = uiBusy;
  if (startWordBtn) startWordBtn.disabled = uiBusy || !canRun;
}

function showResult(markup) {
  result.classList.remove('panel-reveal');
  result.innerHTML = markup;
  result.hidden = false;
  requestAnimationFrame(() => result.classList.add('panel-reveal'));
}

function hideResult() {
  result.classList.remove('panel-reveal');
  result.hidden = true;
  result.innerHTML = '';
}

async function refreshTaskList() {
  if (!scheduleList) return;
  const tasks = await fetchTasks();
  scheduleList.innerHTML = renderTaskList(tasks);
  if (scheduleOverview) scheduleOverview.innerHTML = renderScheduleOverview(tasks);
}

function renderScheduleOverview(tasks) {
  const items = Array.isArray(tasks) ? tasks : [];
  const total = items.length;
  const completed = items.filter((task) => String(task.last_status || '').toLowerCase() === 'success').length;
  const failed = items.filter((task) => ['failed', 'invalid'].includes(String(task.last_status || '').toLowerCase())).length;
  const pending = Math.max(0, total - completed - failed);
  const nextRun = items.map((task) => formatTaskTime(task.next_run_time)).find(Boolean) || '暂无定时任务';
  return `<div class="schedule-overview-head"><strong>任务总览</strong><span>已创建 ${total} 个</span></div>
  <div class="schedule-overview-grid">
    <span><em>待运行</em><b>${pending}</b></span>
    <span><em>已完成</em><b>${completed}</b></span>
    <span><em>失败</em><b>${failed}</b></span>
    <span class="wide"><em>下一次运行</em><b>${escapeHtml(nextRun)}</b></span>
  </div>`;
}

function renderTaskList(tasks) {
  if (!tasks || !tasks.length) return '<li><span>暂无定时任务</span></li>';
    return tasks.map((task) => {
      const taskId = escapeHtml(task.task_id || '');
      const queryText = escapeHtml(task.query || '');
      const scheduleLabel = escapeHtml(task.schedule_label || '非定时任务');
      const nextRunTime = escapeHtml(formatTaskTime(task.next_run_time) || '暂未绑定');
      const statusLabel = escapeHtml(task.status_label || taskStatusLabel(task.last_status));
      const completionText = escapeHtml(task.completion_text || taskCompletionText(task) || `状态：${task.status_label || taskStatusLabel(task.last_status)}`);
      const lastNewCount = Number.isFinite(Number(task.last_new_count)) ? Number(task.last_new_count) : 0;
      const lastOutputPath = escapeHtml(task.last_output_path || '暂无输出');
      const statusClass = escapeHtml(taskStatusClass(task.last_status));
      return `<li data-task-id="${taskId}">
      <div class="task-item-row ${statusClass}">
        <button type="button" class="task-cancel-btn" data-task-cancel data-task-id="${taskId}" title="取消这个定时任务">取消</button>
        <div class="task-item-body">
          <div class="task-title-row"><strong>${queryText}</strong><span class="task-state-pill">运行状态：${statusLabel}</span></div>
          <span class="task-status-line">${completionText}</span>
          <div class="task-meta-grid">
            <span aria-label="调度：${scheduleLabel}"><em>调度</em><b>${scheduleLabel}</b></span>
            <span aria-label="下一次：${nextRunTime}"><em>下一次</em><b>${nextRunTime}</b></span>
            <span aria-label="新增：${lastNewCount} 条"><em>新增</em><b>${lastNewCount} 条</b></span>
            <span aria-label="输出：${lastOutputPath}"><em>输出</em><b>${lastOutputPath}</b></span>
          </div>
        </div>
      </div>
    </li>`;
  }).join('');
}

function taskStatusLabel(status) {
  return {
    success: '已完成',
    failed: '失败',
    scheduled: '待运行',
    invalid: '需重建',
    running: '运行中',
  }[String(status || '').toLowerCase()] || '未运行';
}

function taskStatusClass(status) {
  return {
    success: 'task-success',
    failed: 'task-failed',
    invalid: 'task-invalid',
  }[String(status || '').toLowerCase()] || 'task-pending';
}

function taskCompletionText(task) {
  const status = String(task.last_status || '').toLowerCase();
  const displayTime = formatTaskTime(task.last_run_at);
  if (status === 'success') return displayTime ? `${displayTime} 定时任务已完成` : '定时任务已完成';
  if (status === 'failed') return displayTime ? `${displayTime} 定时任务失败` : '定时任务失败';
  return '';
}

function formatTaskTime(value) {
  if (!value) return '';
  const text = String(value).trim();
  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime())) {
    return `${parsed.getFullYear()}-${pad2(parsed.getMonth() + 1)}-${pad2(parsed.getDate())} ${pad2(parsed.getHours())}:${pad2(parsed.getMinutes())}`;
  }
  const normalized = text.replace('T', ' ');
  const match = normalized.match(/^(.{16})/);
  return match ? match[1] : normalized;
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

function storeJson(key, value) {
  sessionStorage.setItem(key, JSON.stringify(value));
}

function readJson(key) {
  const raw = sessionStorage.getItem(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    sessionStorage.removeItem(key);
    return null;
  }
}

function deriveRawTextDirFromDownload(value) {
  const clean = decodeURIComponent(String(value || '').split('/').pop() || '').replace(/\\.docx$/i, '');
  return clean ? `outputs/${clean}_raw_txt` : '';
}

const agentStages = [
  {
    id: 'intent',
    name: '意图解析 Agent',
    line: '我先把这句话拆成机器能执行的检索任务。',
    problem: '把自然语言问题拆成可执行查询条件，避免后续抓取空跑。',
    metric: '解析四要素',
    messages: [
      '提取关键词、地域、品类和时间窗口。',
      '识别“每天、每周、9点”等定时和推送语义。',
      '把原始问题改写成各来源可接受的搜索参数。',
      '检查查询条件是否过宽，准备交给检索 Agent。',
      '生成来源检索任务包并交给多源检索 Agent。',
    ],
    minMs: 5000,
  },
  {
    id: 'collect',
    name: '多源检索 Agent',
    line: '我正在把同一个需求分发到公开源、公共服务平台和登录态来源。',
    problem: '覆盖至少 3 个招投标来源，并把失败来源降级为可解释状态。',
    metric: '多源调度',
    messages: [
      '拆分中国政府采购网、公共服务平台和剑鱼登录态来源的检索请求。',
      '检查来源返回状态和可访问性。',
      '抓取公告标题、发布时间、地区、开标时间和详情链接。',
      '汇总来源命中数，并把失败原因整理给报告。',
      '每个任务完成后再推进总进度条。',
    ],
    minMs: 5000,
  },
  {
    id: 'clean',
    name: '字段抽取 Agent',
    line: '我正在把抓回来的公告做筛选、字段抽取和风险标注。',
    problem: '把导航噪声、重复公告和过期风险从候选集中清出来，再生成可写入 Word 的字段。',
    metric: '字段抽取',
    messages: [
      '交叉比对标题、发布时间和来源链接。',
      '用内容哈希合并疑似重复公告。',
      '过滤不匹配地区、关键词和时间范围的记录。',
      '调用模型抽取核心摘要、截止风险和行动建议。',
      '形成去重后的可信公告池和字段包。',
    ],
    minMs: 5000,
  },
  {
    id: 'review',
    name: '质量复核 Agent',
    line: '我正在让比赛模型复核字段完整性、事实一致性和来源质量。',
    problem: '让报告不只是列表堆叠，而是能解释来源、字段和风险是否可靠。',
    metric: '质量复核',
    messages: [
      '把候选公告标题、正文摘要、来源状态和匹配统计压缩成模型上下文。',
      '复核关键词、区域、时间范围和字段完整性。',
      '模型超时或回退时，保留规则摘要作为稳定兜底。',
      '整理需要人工复核的失败来源和宽松兜底原因。',
      '把质量复核结果压成报告语言。',
    ],
    minMs: 5000,
  },
  {
    id: 'report',
    name: 'Word 成稿 Agent',
    line: '我正在把所有证据和结论排成一份可下载的正式 Word。',
    problem: '把解析、来源证据、统计和明细整理成可交付文档。',
    metric: '报告成稿',
    messages: [
      '套用正式 Word 标题、条件摘要、来源统计和风险概览。',
      '写入每条公告的来源证据链接、附件、截止时间和核心内容。',
      '生成可下载文件，并记录本次输出路径。',
      '整合真实 pipeline 统计、命中概览和下载信息。',
      '完成下载入口和历史文件刷新提示。',
    ],
    minMs: 5000,
  },
];

function startAgentRun() {
  clearAgentRunTimer();
  agentRunState = {
    index: 0,
    progress: 0,
    completed: [],
    completeRequested: false,
    payload: null,
    failed: false,
    fastForward: false,
    waitingForPayload: false,
    stageStartedAt: performance.now(),
    announcedChecks: new Set(),
    resolve: null,
    frame: null,
    promise: null,
  };
  agentRunState.promise = new Promise((resolve) => { agentRunState.resolve = resolve; });
  agentRunConsole.hidden = false;
  agentRunConsole.classList.remove('panel-reveal');
  requestAnimationFrame(() => agentRunConsole.classList.add('panel-reveal'));
  agentRunLog.textContent = '生成请求已提交，Agent 正在同步解析任务和组织证据。';
  hideResult();
  renderAgentRun();
  agentRunState.frame = requestAnimationFrame(tickAgentRun);
  return agentRunState.promise;
}

function tickAgentRun(now) {
  if (!agentRunState || agentRunState.failed) return;
  const stage = agentStages[agentRunState.index];
  const elapsed = now - agentRunState.stageStartedAt;
  const stageDuration = agentRunState.fastForward ? Math.min(stage.minMs, 900) : stage.minMs;
  const rawProgress = (elapsed / stageDuration) * 100;
  const isFinalStage = agentRunState.index === agentStages.length - 1;
  if (isFinalStage && rawProgress >= 100 && !agentRunState.payload) {
    agentRunState.waitingForPayload = true;
    const carry = Math.max(agentRunState.progress, 96);
    agentRunState.progress = Math.min(99, carry + 0.02);
    renderAgentRun();
    agentRunState.frame = requestAnimationFrame(tickAgentRun);
    return;
  }
  agentRunState.progress = Math.min(100, rawProgress);
  if (agentRunState.progress >= 100) {
    completeVisibleStage();
    if (!agentRunState || !agentRunState.frame) return;
  }
  renderAgentRun();
  agentRunState.frame = requestAnimationFrame(tickAgentRun);
}

function completeVisibleStage() {
  const stage = agentStages[agentRunState.index];
  const isFinalStage = agentRunState.index === agentStages.length - 1;
  if (isFinalStage && !agentRunState.payload) {
    agentRunState.waitingForPayload = true;
    agentRunState.progress = 98;
    return;
  }
  agentRunState.completed = [...agentRunState.completed, stage];
  if (agentRunState.index < agentStages.length - 1) {
    agentRunState.index += 1;
    agentRunState.progress = 0;
    agentRunState.stageStartedAt = performance.now();
    return;
  }
  clearAgentRunTimer();
  renderAgentRun(true);
  if (agentRunState.resolve) agentRunState.resolve(agentRunState.payload);
}

async function completeAgentRun(payload) {
  if (!agentRunState) startAgentRun();
  agentRunState.payload = payload;
  agentRunState.completeRequested = true;
  agentRunState.waitingForPayload = false;
  fastForwardAgentRun();
  if (!agentRunState.frame) {
    renderAgentRun(true);
  }
  if (!agentRunState.frame && agentRunState.resolve) agentRunState.resolve(payload);
  return agentRunState.promise;
}

function fastForwardAgentRun() {
  if (!agentRunState || agentRunState.failed) return;
  agentRunState.fastForward = true;
  const fastDuration = 900;
  agentRunState.stageStartedAt = performance.now() - fastDuration * .92;
}

function failAgentRun(error) {
  if (!agentRunState) startAgentRun();
  clearAgentRunTimer();
  agentRunState.failed = true;
  setReportReady(false, { show: true });
  agentRunLog.textContent = error.message || String(error);
  renderAgentRun(false, error);
  if (agentRunState.resolve) agentRunState.resolve(null);
}

function clearAgentRunTimer() {
  if (agentRunState && agentRunState.frame) {
    cancelAnimationFrame(agentRunState.frame);
    agentRunState.frame = null;
  }
}

function renderAgentRun(done = false, error = null) {
  if (!agentRunState) return;
  const realItems = agentRunState.payload ? agentRunState.payload.pipeline || [] : [];
  const completedStages = realItems.length ? realItems : agentRunState.completed.map((item) => ({ ...item, status: 'done', detail: item.problem }));
  agentCompletedRail.innerHTML = completedStages.map((item, index) => `<div class="agent-completed-chip ${escapeHtml(item.status || 'done')}">
    <span>${String(index + 1).padStart(2, '0')}</span>
    <strong>${escapeHtml(item.name || '')}</strong>
    <small>${escapeHtml(statusText(item.status || 'done'))}</small>
  </div>`).join('');

  const stage = agentStages[Math.min(agentRunState.index, agentStages.length - 1)];
  const currentPipelineItem = realItems.find((item) => item.id === stage.id) || {};
  const progressValue = done ? 100 : Math.min(100, agentRunState.progress);
  const taskPosition = (progressValue / 100) * stage.messages.length;
  const completedMessageCount = done ? stage.messages.length : Math.min(stage.messages.length, Math.floor(taskPosition));
  const messageIndex = Math.min(stage.messages.length - 1, completedMessageCount);
  const overallProgress = coarseOverallProgress(progressValue, completedMessageCount, stage.messages.length, done);
  const progressText = overallProgress.toFixed(0);
  const thinkingItems = stage.messages.map((message, index) => `<li class="${messageStatusClass(stage.id, index, completedMessageCount, messageIndex, done, error)}">
    <div class="agent-thinking-row">
      <span class="agent-thinking-text">${escapeHtml(message)}</span>
      <span class="agent-thinking-check" aria-hidden="true">✓</span>
    </div>
    <div class="agent-task-progress" aria-hidden="true"><span style="width:${taskProgressPercent(index, taskPosition, completedMessageCount, done).toFixed(1)}%"></span></div>
  </li>`).join('');
  const summarizing = agentRunState.waitingForPayload && !done && !error;
  const stateLabel = error ? '失败' : (done ? '已完成' : (summarizing ? '总结中' : '运行中'));
  const detail = error
    ? (error.message || String(error))
    : (summarizing ? 'AI 正在总结来源证据、核对命中结果，并生成最终 Word 与原文问答索引。' : (currentPipelineItem.detail || stage.problem));
  const metric = currentPipelineItem.metric || stage.metric;
  agentActiveCard.className = `agent-active-card${error ? ' failed' : ''}`;
  agentActiveCard.innerHTML = `<div class="agent-card-top">
    <span class="agent-step-index">${String(agentRunState.index + 1).padStart(2, '0')}</span>
    <span class="agent-state-badge">${stateLabel}</span>
  </div>
  <h3>${escapeHtml(stage.name)}</h3>
  <p class="agent-speech">${escapeHtml(error ? '我在当前节点遇到了问题，已停止生成。' : (summarizing ? 'Agent 正在总结命中结果，形成最终答案和可下载报告。' : stage.line))}</p>
  <p class="agent-problem">${escapeHtml(detail)}</p>
  <ul class="agent-thinking">${thinkingItems}</ul>
  <div class="agent-mini-bar" aria-label="Agent 总进度"><span style="width:${progressText}%"></span></div>
  <p class="agent-meta-line">${escapeHtml(metric)} · ${progressText}%</p>`;
  if (!error) {
    if (done) {
      agentRunLog.textContent = agentRunState.payload
        ? 'Agent 已完成总结，最终报告和原文问答已输出到下方。'
        : 'Agent 正在总结命中结果、生成 Word 和原文问答索引。';
    } else if (summarizing) {
      agentRunLog.textContent = 'Agent 正在总结命中结果、生成 Word 和原文问答索引。';
    } else {
      agentRunLog.textContent = `${stage.name}：${stage.problem}`;
    }
  }
}

function taskProgressPercent(index, taskPosition, completedMessageCount, done) {
  if (done || index < completedMessageCount) return 100;
  if (index === completedMessageCount) return Math.max(0, Math.min(96, (taskPosition - index) * 100));
  return 0;
}

function coarseOverallProgress(progressValue, completedMessageCount, taskCount, done) {
  if (done) return 100;
  const taskSize = 100 / taskCount;
  const base = Math.max(0, completedMessageCount) * taskSize;
  const remainder = progressValue - base;
  const smallBump = Math.min(taskSize * .35, Math.max(0, remainder) * .35);
  return Math.min(99, base + smallBump);
}

function messageStatusClass(stageId, index, completedMessageCount, messageIndex, done, error) {
  if (done || index < completedMessageCount) {
    const checkKey = `${stageId}:${index}`;
    const isNew = agentRunState && !agentRunState.announcedChecks.has(checkKey);
    if (agentRunState) agentRunState.announcedChecks.add(checkKey);
    return isNew ? 'done just-done' : 'done';
  }
  if (!error && index === messageIndex) return 'current';
  return '';
}

function statusText(status) {
  return {
    done: '完成',
    warning: '需关注',
    failed: '失败',
    skipped: '跳过',
    running: '运行中',
    waiting: '等待',
  }[status] || status;
}

function renderIntent(payload) {
  const regionParts = [payload.province, payload.city, payload.district].filter(Boolean).join(' / ');
  const sourceLabel = payload.parse_source === 'llm' ? 'AI 模型解析' : '规则兜底';
  const modelLine = payload.model ? `模型：${escapeHtml(payload.model)} · 置信度：${Math.round((Number(payload.confidence || 0)) * 100)}%` : '已使用规则解析';
  const stepRows = (payload.steps || []).map((step) => `<tr>
    <td>${escapeHtml(step.name || '')}</td>
    <td>${escapeHtml(step.status || '')}</td>
    <td>${escapeHtml(step.detail || '')}</td>
  </tr>`).join('') || '<tr><td colspan="3">未记录解析步骤。</td></tr>';
  const fallback = payload.fallback_reason ? `<p class="muted">回退原因：${escapeHtml(payload.fallback_reason)}</p>` : '';
  return `${renderIntentSummary(payload, regionParts)}
  ${renderSchedulePreview(payload)}
  <details class="source ${payload.parse_source === 'llm' ? 'success' : 'warning'} collapsible-panel parse-agent-panel">
    <summary>AI 意图解析 Agent · ${escapeHtml(sourceLabel)}</summary>
    <div class="collapsible-body">
      <span class="badge">${escapeHtml(sourceLabel)}</span>
      <h2>AI 意图解析 Agent</h2>
      <p>${modelLine} · 耗时：${escapeHtml(String(payload.elapsed_seconds || 0))}s</p>
      ${fallback}
      <details class="compact-details">
        <summary>查看解析步骤</summary>
        <div class="table-scroll"><table><thead><tr><th>步骤</th><th>状态</th><th>说明</th></tr></thead><tbody>${stepRows}</tbody></table></div>
      </details>
    </div>
  </details>`;
}

function renderIntentSummary(payload, regionParts) {
  return `<div class="intent-summary-grid">
    ${factCard('关键词', payload.keyword || '未识别')}
    ${factCard('区域', payload.region || '未限定')}
    ${factCard('行政层级', regionParts || '未限定')}
    ${factCard('检索时间窗', `${payload.start_date} 至 ${payload.end_date}`)}
  </div>`;
}

function renderSchedulePreview(payload) {
  const scheduled = Boolean(payload.is_scheduled);
  const stateLabel = scheduled ? '可创建' : '即时任务';
  const panelClass = scheduled ? 'schedule-preview ready' : 'schedule-preview idle';
  const openAttr = scheduled ? ' open' : '';
  const actionMarkup = scheduled
    ? `<div class="actions schedule-preview-actions"><button type="button" data-create-schedule><span>创建定时任务</span></button><a class="button secondary" href="#/archive">查看任务</a></div>`
    : '';
  return `<details class="${panelClass} collapsible-panel"${openAttr}>
    <summary>调度预览 · ${escapeHtml(stateLabel)}</summary>
    <div class="collapsible-body">
      <div class="schedule-head">
        <div>
          <p class="eyebrow">SCHEDULE PREVIEW</p>
          <h2>调度预览</h2>
        </div>
        <span class="badge">${stateLabel}</span>
      </div>
      <div class="schedule-facts">
        ${scheduleFact('任务目标', intentTargetText(payload), true)}
        ${scheduleFact('触发器', scheduled ? (payload.schedule_label || '待确认') : '无定时语义')}
        ${scheduleFact('下一次运行', scheduled ? scheduleNextText(payload) : '未创建')}
        ${scheduleFact('执行策略', scheduled ? '到点自动生成增量 Word' : '可直接生成 Word')}
      </div>
      ${actionMarkup}
    </div>
  </details>`;
}

function renderScheduleSuccess(payload) {
  const nextRun = payload.next_run_time || (payload.scheduler_bound ? '已绑定，等待调度器返回下一次时间' : '当前 Web 调度器未绑定');
  const boundLabel = payload.scheduler_bound ? '已绑定' : '待 Worker';
  return `<div class="schedule-receipt panel">
    <div class="schedule-head">
      <div>
        <p class="eyebrow">TASK RECEIPT</p>
        <h2>任务回执</h2>
      </div>
      <span class="badge">${boundLabel}</span>
    </div>
    <h3>定时任务已创建</h3>
    <p class="muted">${escapeHtml(payload.message || '')}</p>
    <div class="schedule-facts">
      ${scheduleFact('任务 ID', payload.task_id || '', true)}
      ${scheduleFact('任务目标', intentTargetText(payload), true)}
      ${scheduleFact('触发器', payload.schedule_label || '待确认')}
      ${scheduleFact('下一次运行', nextRun)}
      ${scheduleFact('执行策略', '到点自动运行原始提示词')}
      ${scheduleFact('输出', '增量 Word + 右侧状态更新')}
    </div>
  </div>`;
}

function factCard(label, value) {
  return `<div class="fact-card"><span>${escapeHtml(label)}</span><strong>${escapeHtml(String(value ?? ''))}</strong></div>`;
}

function scheduleFact(label, value, wide = false) {
  return `<div class="schedule-fact${wide ? ' wide' : ''}"><span>${escapeHtml(label)}</span><strong>${escapeHtml(String(value ?? ''))}</strong></div>`;
}

function intentTargetText(payload) {
  const keyword = payload.keyword || '未识别关键词';
  const region = payload.region || '未限定区域';
  return `${region} · ${keyword}`;
}

function scheduleNextText(payload) {
  if (payload.run_date) return payload.run_date;
  if (payload.frequency === 'minutely') return `创建后每 ${payload.interval_minutes || 1} 分钟运行`;
  if (payload.schedule_label) return payload.schedule_label;
  if (payload.send_time) return payload.send_time;
  return '创建后由调度器计算';
}

function renderRun(payload) {
  const visibleSources = (payload.sources || []);
  const sources = visibleSources.map((s) => `<div class="source ${s.status}">
    <span class="badge">${escapeHtml(s.status_label || s.status)}</span>
    <h3>${escapeHtml(compactText(s.source, 34))}</h3>
    <p>抓取条数：${s.records} | ${escapeHtml(s.authority_tier || s.auth_note || (s.authenticated ? '登录态：是' : '公开源'))}</p>
    ${(s.coverage || s.matched_region || s.smoke_status) ? `<p class="muted">覆盖：${escapeHtml(s.coverage || '未标注')}${s.matched_region ? `；匹配地区：${escapeHtml(s.matched_region)}` : ''}${s.smoke_status ? `；Smoke：${escapeHtml(s.smoke_status)}` : ''}</p>` : ''}
    ${renderExpandableText('检索策略', s.search_strategy, 74)}
    ${renderExpandableText('失败原因', s.error, 86)}
  </div>`).join('') || '<div class="panel"><p class="muted">本次没有成功命中的来源卡片，Word 报告仍会保留完整运行说明。</p></div>';
  const rows = payload.preview.map((r) => `<tr>
    <td>${escapeHtml(compactText(r.title, 58))}</td><td>${escapeHtml(r.publish_date)}</td><td>${escapeHtml(compactText(r.source, 34))}</td>
    <td>${escapeHtml(compactText(r.deadline, 34))}</td><td>${escapeHtml(compactText(r.risk, 48))}</td>
  </tr>`).join('') || '<tr><td colspan="5">暂无新增匹配公告，已生成空结果报告。</td></tr>';
  const agent = renderAgent(payload.agent || {});
  const mission = renderMissionPanel(payload.pipeline || []);
  const fallbackCount = payload.match_stats ? payload.match_stats.fallback : 0;
  const fallbackHint = fallbackCount > 0
    ? '已启用宽松兜底：严格筛选为空时，从原始候选池保留可疑似相关记录，需人工复核。'
    : '宽松兜底为 0 条：本次严格筛选已有有效结果，未触发宽松候选池。';
  return `${mission}
  <div class="cards">
    ${metric('原始命中', payload.match_stats ? payload.match_stats.raw : payload.records)}
    ${metric('严格保留', payload.match_stats ? payload.match_stats.strict : payload.records)}
    ${metric('宽松兜底', `${fallbackCount} 条`)}
    ${metric('输出状态', payload.is_empty_report ? '空结果报告' : '可下载')}
  </div>
  <div class="panel"><p class="muted">${escapeHtml(fallbackHint)}</p></div>
  <div class="panel">
    <h2>Word 文件</h2>
    ${renderExpandableText('文件名', payload.file_name, 52)}
    <div class="actions"><a class="button" href="${payload.download_url}">下载 Word</a><a class="button secondary" href="#/corpus">前往原文问答</a></div>
    <p class="muted">原文语料：${escapeHtml(payload.raw_text_files || 0)} 个 TXT</p>
  </div>
  ${renderCorpusEntry(payload)}
  <div class="source-grid">${sources}</div>
  ${agent}
  <div class="panel">
    <h2>结果预览</h2>
    <div class="table-scroll"><table><thead><tr><th>标题</th><th>发布时间</th><th>来源</th><th>开标/截止</th><th>风险</th></tr></thead><tbody>${rows}</tbody></table></div>
  </div>`;
}

function renderCorpusEntry(payload) {
  if (!payload.raw_text_dir) return '';
  return `<div class="panel">
    <h2>原文 TXT 证据库</h2>
    <p class="muted">本次已摘取 ${escapeHtml(payload.raw_text_files || 0)} 个 TXT 原文文件，可进入独立页面让 AI 只基于原文回答。</p>
    <div class="actions"><a class="button" href="#/corpus">打开原文问答 Agent</a></div>
  </div>`;
}

function renderCorpusPanel(payload) {
  if (!payload.raw_text_dir) return '';
  return `<div class="panel ask-panel" data-corpus-panel>
    <h2>原文问答 Agent</h2>
    <p class="muted">基于本次生成时保存的公告原文追问，回答会附带引用来源。</p>
    <textarea data-corpus-question class="ask-input" spellcheck="false">这些招标里我应该优先关注哪些项目，下一步采取什么措施？</textarea>
    <div class="actions"><button type="button" data-ask-corpus data-raw-text-dir="${escapeHtml(payload.raw_text_dir)}"><span>基于原文回答</span></button></div>
    <div data-corpus-answer class="result-answer"></div>
  </div>`;
}

function renderCorpusAnswer(payload) {
  const citations = (payload.citations || []).map((item) => `<li>
    <strong>${escapeHtml(item.title || item.file)}</strong>
    <span>${escapeHtml(item.source || '')}</span>
    ${item.url ? `<a href="${escapeHtml(item.url)}" target="_blank" rel="noreferrer">来源链接</a>` : ''}
    ${renderExpandableText('引用片段', item.snippet, 120)}
  </li>`).join('') || '<li><span>暂无引用。</span></li>';
  return `<div class="card">
    <span class="muted">${escapeHtml(corpusStatusText(payload.llm_status, payload.error))}</span>
    <strong>回答</strong>
    <p>${escapeHtml(payload.answer || '')}</p>
  </div>
  <h3>引用原文</h3>
  <ul class="list">${citations}</ul>`;
}

function corpusStatusText(status, error) {
  const labels = {
    used: '模型已基于原文回答',
    fallback: '模型未返回有效答案，已使用本地原文回答',
    disabled: '模型未启用，已使用本地原文回答',
    failed: '模型调用失败，已使用本地原文回答',
  };
  const label = labels[status] || '原文问答结果';
  return error ? `${label}；状态：${error}` : label;
}

function renderMissionPanel(items) {
  if (!items || !items.length) return '';
  return `<details class="panel compact-details">
    <summary>Agent 接力完成图</summary>
    <div class="mission-track result-mission">${items.map((item, index) => `<article class="mission-node ${escapeHtml(item.status || 'done')}">
      <span>${String(index + 1).padStart(2, '0')}</span>
      <strong>${escapeHtml(item.name)}</strong>
      <small>${escapeHtml(item.role || '')}</small>
      <em>${escapeHtml(item.metric || '')}</em>
    </article>`).join('')}</div>
  </details>`;
}

function renderHealth(payload) {
  const dependencies = (payload.dependencies || []).map((item) => `<tr>
    <td>${escapeHtml(item.package)}</td><td>${escapeHtml(item.module)}</td><td>${item.ok ? '已安装' : '缺失'}</td>
  </tr>`).join('');
  const sources = (payload.sources || []).map((s) => `<div class="source ${s.smoke_status === 'success' ? 'success' : (s.smoke_status === 'failed' ? 'failed' : 'empty')}">
    <span class="badge">${escapeHtml(s.recommended ? '主演示' : '可选')}</span>
    <h3>${escapeHtml(s.source)}</h3>
    <p>${escapeHtml(s.role || '')}</p>
    <p class="muted">${escapeHtml(sourceHealthMessage(s))}</p>
  </div>`).join('');
  const recs = (payload.recommendations || []).map((item) => `<li><span>${escapeHtml(item)}</span></li>`).join('') || '<li><span>当前无额外建议。</span></li>';
  return `<div class="cards">
    ${metric('体检状态', payload.status)}
    ${metric('模型', payload.llm && payload.llm.model)}
    ${metric('API Key', payload.llm && payload.llm.api_key_configured ? '已配置' : '未配置')}
    ${metric('密钥来源', payload.llm && payload.llm.api_key_source ? payload.llm.api_key_source : '未配置')}
    ${metric('剑鱼Cookie', payload.cookies && payload.cookies.jianyu360 && payload.cookies.jianyu360.configured ? '已配置' : '未配置')}
  </div>
  <div class="panel">
    <h2>运行体检</h2>
    ${renderExpandableText('模型状态', payload.llm && payload.llm.message ? payload.llm.message : '', 100)}
    <div class="table-scroll"><table><thead><tr><th>依赖</th><th>模块</th><th>状态</th></tr></thead><tbody>${dependencies}</tbody></table></div>
  </div>
  <div class="source-grid">${sources}</div>
  <div class="panel"><h2>建议</h2><ul class="list">${recs}</ul></div>`;
}

function sourceHealthMessage(source) {
  const status = source.smoke_status || '';
  const message = source.message || '';
  if (status === 'success') return message || '来源可访问。';
  if (status === 'login-needed') return '需要配置登录 Cookie 后才能验证。';
  if (status === 'skipped') return message || '该来源会在实际地区查询时动态验证。';
  if (status === 'failed') {
    if (source.http_status === 403 || message.includes('403')) {
      return '访问被目标站点拒绝，本次会自动隔离该来源。';
    }
    const lowerMessage = message.toLowerCase();
    if (lowerMessage.includes('proxy') || message.includes('代理')) {
      return '网络代理连接失败，本次会自动隔离该来源。';
    }
    return '来源暂时不可访问，本次会自动隔离该来源。';
  }
  return message || '状态待确认。';
}

function renderAgent(agent) {
  const steps = (agent.steps || []).map((step) => `<tr>
    <td>${escapeHtml(step.name)}</td><td>${escapeHtml(step.status)}</td><td>${renderExpandableText('说明', step.detail, 80)}</td>
  </tr>`).join('') || '<tr><td colspan="3">未记录 Agent 步骤。</td></tr>';
  return `<div class="panel">
    <h2>Agent 提示词链路</h2>
    <p class="muted">${agent.enabled ? `已启用模型：${escapeHtml(agent.model || '')}` : '模型审阅未执行：请在本机 config.local.json 配置 llm.api_key。'}</p>
    ${renderExpandableText('模型摘要', agent.summary, 110)}
    ${renderExpandableText('回退原因', agent.error, 96)}
    <details class="compact-details">
      <summary>查看 Agent 步骤</summary>
      <div class="table-scroll"><table><thead><tr><th>步骤</th><th>状态</th><th>说明</th></tr></thead><tbody>${steps}</tbody></table></div>
    </details>
  </div>`;
}

function metric(label, value) {
  const shown = value ?? '';
  return `<div class="card"><span class="muted">${escapeHtml(label)}</span><strong>${escapeHtml(String(shown))}</strong></div>`;
}

function showError(error) {
  showResult(`<div class="source failed"><span class="badge">失败</span>${renderExpandableText('失败原因', error.message || String(error), 110)}</div>`);
}

function compactText(value, limit = 80) {
  const text = String(value ?? '').replace(/\\s+/g, ' ').trim();
  if (text.length <= limit) return text;
  return `${text.slice(0, Math.max(0, limit - 1))}…`;
}

function renderExpandableText(label, value, limit = 96) {
  const text = String(value ?? '').trim();
  if (!text) return '';
  const compact = compactText(text, limit);
  if (compact === text) return `<span class="compact-text">${escapeHtml(text)}</span>`;
  return `<details class="fold-text">
    <summary>${escapeHtml(label)}：${escapeHtml(compact)}</summary>
    <p>${escapeHtml(text)}</p>
  </details>`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
"""


def _escape_dict(payload: dict) -> str:
    import html
    import json

    return html.escape(json.dumps(payload, ensure_ascii=False, indent=2))
