from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime, time as datetime_time
import copy
import json
import re
import time
from typing import Any
from zoneinfo import ZoneInfo

from .config import resolve_llm_api_key
from .llm import HackathonLLMClient, _extract_json
from .models import AgentStep, QueryIntent, normalize_space
from .nlp import parse_query


SHANGHAI_TZ = ZoneInfo("Asia/Shanghai")
DEFAULT_INTENT_MODELS = ["kimi-k2.6", "qwen3.6-plus", "deepseek-v4-pro"]
DEFAULT_INTENT_TIMEOUT = 12
DEFAULT_INTENT_TOTAL_TIMEOUT = 25
INTENT_TIMEOUT_CAP = 12
INTENT_MAX_TOKENS_CAP = 450
ALLOWED_FREQUENCIES = {"daily", "weekly", "monthly", "minutely", "once"}
ALLOWED_WEEKDAYS = {"mon", "tue", "wed", "thu", "fri", "sat", "sun"}
SHARED_GATEWAY_ERROR_MARKERS = (
    "502",
    "503",
    "504",
    "bad gateway",
    "gateway timeout",
    "gateway time-out",
    "readtimeout",
    "connecttimeout",
    "connectionerror",
    "connection aborted",
    "temporarily unavailable",
)
KNOWN_LANDMARK_GEO = {
    "哈巴雪山": ("云南省", "迪庆藏族自治州", "香格里拉市"),
}


@dataclass
class IntentParseResult:
    intent: QueryIntent
    parse_source: str = "rule"
    model: str = ""
    confidence: float = 0.0
    steps: list[AgentStep] = field(default_factory=list)
    fallback_reason: str | None = None
    elapsed_seconds: float = 0.0
    warnings: list[str] = field(default_factory=list)
    raw_payload: dict[str, Any] = field(default_factory=dict)


SYSTEM_PROMPT = """你是招投标查询意图解析 Agent。只输出 JSON，不要 Markdown 或解释。
在心里按四步判断：Extractor 提取业务主题词；GeoNormalizer 归一化地点；ScheduleParser 解析时间/频率；Verifier 校验字段。
顶层只允许输出 keyword、region、province、city、district、start_date、end_date、frequency、send_time、weekday、month_day、interval_minutes、run_date、confidence、steps、warnings。
禁止输出 query、today、timezone、rule_baseline、jionlp_candidates、return_json_keys 等输入字段。
keyword 要去掉口语词和“招标/采购/公告/信息/项目”等模板词；地标可作为 region；行政层级不确定填 null。
"""


def parse_intent_with_agent(query: str, config: dict, today: date | None = None) -> IntentParseResult:
    started = time.perf_counter()
    today = today or datetime.now(SHANGHAI_TZ).date()
    rule_intent = parse_query(query, today=today)
    jionlp_candidates = _collect_jionlp_candidates(query, today)

    api_key, _ = resolve_llm_api_key(config)
    llm_config = config.get("llm", {}) or {}
    if not (bool(llm_config.get("enabled", False)) and api_key):
        return _rule_result(
            rule_intent,
            started,
            "模型未启用或未配置 API Key，使用规则解析。",
            jionlp_candidates,
        )

    errors: list[str] = []
    deadline = started + float(llm_config.get("intent_total_timeout", DEFAULT_INTENT_TOTAL_TIMEOUT) or DEFAULT_INTENT_TOTAL_TIMEOUT)
    for model in _intent_models(config):
        try:
            remaining_seconds = deadline - time.perf_counter()
            if remaining_seconds < 2:
                errors.append(f"{model}: 意图解析总耗时预算已用完")
                break
            model_config = copy.deepcopy(config)
            model_config.setdefault("llm", {})["_intent_effective_timeout"] = max(2, int(remaining_seconds))
            client = _build_intent_client(model_config, model)
            if not client.enabled:
                errors.append(f"{model}: 模型未启用或 API Key 缺失")
                continue
            payload = _call_intent_json(client, _intent_messages(query, today, rule_intent, jionlp_candidates))
            intent, confidence, steps, warnings = _coerce_payload(payload, rule_intent)
            return IntentParseResult(
                intent=intent,
                parse_source="llm",
                model=model,
                confidence=confidence,
                steps=steps,
                fallback_reason=None,
                elapsed_seconds=round(time.perf_counter() - started, 2),
                warnings=warnings,
                raw_payload=payload,
            )
        except Exception as exc:
            errors.append(_summarize_model_error(model, exc))

    reason = _combine_model_errors(errors)
    return _rule_result(rule_intent, started, reason, jionlp_candidates)


def _rule_result(
    intent: QueryIntent,
    started: float,
    fallback_reason: str,
    jionlp_candidates: dict[str, Any] | None = None,
) -> IntentParseResult:
    steps = [
        AgentStep("Extractor", "回退", "已使用本地规则提取关键词、时间和调度语义。"),
        AgentStep("GeoNormalizer", "回退", "模型未完成结构化校验，保留规则解析的区域结果。"),
        AgentStep("ScheduleParser", "回退", "发送频率与时间使用规则解析结果。"),
        AgentStep("Verifier", "完成", "规则结果已归一化为 QueryIntent。"),
    ]
    warnings = []
    if jionlp_candidates and jionlp_candidates.get("error"):
        warnings.append(str(jionlp_candidates["error"]))
    return IntentParseResult(
        intent=intent,
        parse_source="rule",
        model="",
        confidence=0.0,
        steps=steps,
        fallback_reason=fallback_reason,
        elapsed_seconds=round(time.perf_counter() - started, 2),
        warnings=warnings,
    )


def _intent_models(config: dict) -> list[str]:
    llm_config = config.get("llm", {}) or {}
    raw = llm_config.get("intent_models") or config.get("llm_intent_models") or DEFAULT_INTENT_MODELS
    if isinstance(raw, str):
        values = [item.strip() for item in raw.split(",")]
    else:
        values = [str(item).strip() for item in raw]
    return [item for item in values if item] or DEFAULT_INTENT_MODELS


def _build_intent_client(config: dict, model: str) -> HackathonLLMClient:
    intent_config = copy.deepcopy(config)
    llm_config = intent_config.setdefault("llm", {})
    llm_config["model"] = model
    requested_timeout = int(
        llm_config.get("_intent_effective_timeout")
        or llm_config.get("intent_timeout", DEFAULT_INTENT_TIMEOUT)
        or DEFAULT_INTENT_TIMEOUT
    )
    llm_config["timeout"] = min(requested_timeout, INTENT_TIMEOUT_CAP)
    requested_max_tokens = int(llm_config.get("intent_max_tokens", INTENT_MAX_TOKENS_CAP) or INTENT_MAX_TOKENS_CAP)
    llm_config["max_tokens"] = min(requested_max_tokens, INTENT_MAX_TOKENS_CAP)
    llm_config["stream"] = bool(llm_config.get("intent_stream", False))
    llm_config["json_mode"] = True
    return HackathonLLMClient.from_config(intent_config)


def _call_intent_json(client: Any, messages: list[dict[str, str]]) -> dict[str, Any]:
    chat = getattr(client, "chat", None)
    if callable(chat):
        try:
            content = chat(messages, temperature=0.1, force_stream=False, allow_response_format=True)
        except TypeError as exc:
            if "unexpected keyword argument" not in str(exc):
                raise
            content = chat(messages, temperature=0.1)
        if isinstance(content, dict):
            return content
        return _extract_json(str(content))
    return client.json_chat(messages, temperature=0.1)


def _is_shared_gateway_failure(exc: Exception) -> bool:
    text = f"{type(exc).__name__}: {exc}".lower()
    return any(marker in text for marker in SHARED_GATEWAY_ERROR_MARKERS)


def _gateway_fallback_reason(exc: Exception) -> str:
    text = f"{type(exc).__name__}: {exc}".lower()
    if "502" in text or "bad gateway" in text:
        return "模型网关暂不可用（HTTP 502），已使用规则解析。"
    if "503" in text:
        return "模型服务暂不可用（HTTP 503），已使用规则解析。"
    if "504" in text or "gateway timeout" in text or "gateway time-out" in text:
        return "模型网关响应超时（HTTP 504），已使用规则解析。"
    if "readtimeout" in text or "connecttimeout" in text:
        return "模型请求超时，已使用规则解析。"
    return "模型网络暂不可用，已使用规则解析。"


def _summarize_model_error(model: str, exc: Exception) -> str:
    if _is_shared_gateway_failure(exc):
        return f"{model}: {_gateway_fallback_reason(exc).removesuffix('，已使用规则解析。')}"
    message = normalize_space(str(exc)) or type(exc).__name__
    message = re.sub(r"https?://\S+", "[endpoint]", message)
    if len(message) > 160:
        message = f"{message[:157]}..."
    return f"{model}: {type(exc).__name__}: {message}"


def _combine_model_errors(errors: list[str]) -> str:
    if not errors:
        return "模型解析失败，已使用规则解析。"
    return "；".join(errors) + "；已使用规则解析。"


def _intent_messages(
    query: str,
    today: date,
    rule_intent: QueryIntent,
    jionlp_candidates: dict[str, Any],
) -> list[dict[str, str]]:
    payload = {
        "query": query,
        "today": today.isoformat(),
        "timezone": "Asia/Shanghai",
        "rule_baseline": _intent_to_payload(rule_intent),
        "jionlp_candidates": jionlp_candidates,
        "return_json_keys": [
            "keyword",
            "region",
            "province",
            "city",
            "district",
            "start_date",
            "end_date",
            "frequency",
            "send_time",
            "weekday",
            "month_day",
            "interval_minutes",
            "run_date",
            "confidence",
            "steps",
            "warnings",
        ],
    }
    return [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": json.dumps(payload, ensure_ascii=False, separators=(",", ":"))},
    ]


def _intent_to_payload(intent: QueryIntent) -> dict[str, Any]:
    return {
        "raw_query": intent.raw_query,
        "keyword": intent.keyword,
        "region": intent.region,
        "province": intent.province,
        "city": intent.city,
        "district": intent.district,
        "start_date": intent.start_date.isoformat(),
        "end_date": intent.end_date.isoformat(),
        "frequency": intent.frequency,
        "send_time": intent.send_time,
        "weekday": intent.weekday,
        "month_day": intent.month_day,
        "interval_minutes": intent.interval_minutes,
        "run_date": intent.run_date.isoformat() if intent.run_date else None,
    }


def _collect_jionlp_candidates(query: str, today: date) -> dict[str, Any]:
    candidates: dict[str, Any] = {"available": False}
    try:
        import jionlp as jio  # type: ignore
    except Exception as exc:  # pragma: no cover - depends on optional dependency install state.
        candidates["error"] = f"JioNLP 不可用：{type(exc).__name__}: {exc}"
        return candidates

    candidates["available"] = True
    base_dt = datetime.combine(today, datetime_time(12, 0), tzinfo=SHANGHAI_TZ)
    try:
        candidates["location"] = jio.parse_location(query, town_village=True, change2new=True)
    except Exception as exc:  # pragma: no cover - third-party parser can change behavior.
        candidates["location_error"] = f"{type(exc).__name__}: {exc}"
    try:
        candidates["time"] = jio.parse_time(query, time_base=base_dt.timestamp(), period_results_num=2)
    except Exception as exc:  # pragma: no cover - third-party parser can change behavior.
        candidates["time_error"] = f"{type(exc).__name__}: {exc}"
    return candidates


def _coerce_payload(payload: dict[str, Any], rule_intent: QueryIntent) -> tuple[QueryIntent, float, list[AgentStep], list[str]]:
    if not isinstance(payload, dict):
        raise ValueError("模型返回不是 JSON 对象")
    if _looks_like_prompt_echo(payload):
        raise ValueError("模型返回了提示词输入而不是意图解析结果")

    keyword = normalize_space(_string_or_none(payload.get("keyword"))) or rule_intent.keyword
    province = _string_or_none(payload.get("province"))
    city = _string_or_none(payload.get("city"))
    district = _string_or_none(payload.get("district"))
    region = _string_or_none(payload.get("region")) or district or city or province or rule_intent.region
    region = region or _extract_landmark_region(rule_intent.raw_query)
    if region in KNOWN_LANDMARK_GEO:
        known_province, known_city, known_district = KNOWN_LANDMARK_GEO[region]
        province = province or known_province
        city = city or known_city
        district = district or known_district
    province, city, district = _merge_rule_geo(region, province, city, district, rule_intent)
    keyword = _clean_model_keyword(keyword, region, province, city, district) or rule_intent.keyword
    start_date = _parse_iso_date(payload.get("start_date"), rule_intent.start_date)
    end_date = _parse_iso_date(payload.get("end_date"), rule_intent.end_date)
    if end_date < start_date:
        start_date, end_date = rule_intent.start_date, rule_intent.end_date

    frequency = _coerce_frequency(payload.get("frequency"))
    send_time = _coerce_send_time(payload.get("send_time"))
    weekday = _coerce_weekday(payload.get("weekday")) if frequency == "weekly" else None
    month_day = _coerce_month_day(payload.get("month_day")) if frequency == "monthly" else None
    interval_minutes = _coerce_positive_int(payload.get("interval_minutes")) if frequency == "minutely" else None
    run_date = _parse_iso_date(payload.get("run_date"), None) if frequency == "once" else None

    intent = QueryIntent(
        raw_query=rule_intent.raw_query,
        keyword=keyword,
        region=region,
        start_date=start_date,
        end_date=end_date,
        frequency=frequency,
        send_time=send_time,
        weekday=weekday,
        month_day=month_day,
        interval_minutes=interval_minutes,
        run_date=run_date,
        province=province,
        city=city,
        district=district,
    )
    confidence = _coerce_confidence(payload.get("confidence"))
    if confidence == 0.0 and _string_or_none(payload.get("confidence")) is None:
        confidence = 0.75
    steps = _coerce_steps(payload.get("steps"), intent)
    warnings = _coerce_warnings(payload.get("warnings"))
    return intent, confidence, steps, warnings


def _looks_like_prompt_echo(payload: dict[str, Any]) -> bool:
    prompt_keys = {
        "query",
        "today",
        "timezone",
        "rule_baseline",
        "jionlp_candidates",
        "output_schema",
        "required_json_shape",
        "return_json_keys",
    }
    intent_keys = {
        "keyword",
        "region",
        "province",
        "city",
        "district",
        "start_date",
        "end_date",
        "frequency",
        "send_time",
        "confidence",
        "steps",
        "warnings",
    }
    return bool(prompt_keys & payload.keys()) and not bool(intent_keys & payload.keys())


def _merge_rule_geo(
    region: str | None,
    province: str | None,
    city: str | None,
    district: str | None,
    rule_intent: QueryIntent,
) -> tuple[str | None, str | None, str | None]:
    if not rule_intent.region:
        return province, city, district
    if region and _same_geo_name(region, rule_intent.region):
        return (
            province or rule_intent.province,
            city or rule_intent.city,
            district or rule_intent.district,
        )
    if district and rule_intent.district and _same_geo_name(district, rule_intent.district):
        return province or rule_intent.province, city or rule_intent.city, district
    if city and rule_intent.city and _same_geo_name(city, rule_intent.city):
        return province or rule_intent.province, city, district
    return province, city, district


def _same_geo_name(left: str | None, right: str | None) -> bool:
    def compact(value: str | None) -> str:
        text = normalize_space(value)
        return re.sub(r"(省|市|县|区|自治州|地区|盟)$", "", text)

    left_compact = compact(left)
    right_compact = compact(right)
    return bool(left_compact and right_compact and left_compact == right_compact)


def _clean_model_keyword(
    keyword: str,
    region: str | None,
    province: str | None,
    city: str | None,
    district: str | None,
) -> str:
    cleaned = normalize_space(keyword)
    for geo in (region, province, city, district):
        for token in _geo_keyword_tokens(geo):
            cleaned = cleaned.replace(token, " ")
    for filler in (
        "我想",
        "我",
        "想",
        "看一看",
        "看看",
        "有没有",
        "什么",
        "好东西",
        "好物",
        "那一片",
        "一些",
        "投一些",
        "投资",
        "投标",
        "投",
        "招投标",
        "招标",
        "采购",
        "公告",
        "信息",
        "项目",
        "相关",
        "的",
    ):
        cleaned = cleaned.replace(filler, " ")
    cleaned = re.sub(r"[\s,，/、|]+", " ", cleaned)
    return normalize_space(cleaned)


def _geo_keyword_tokens(value: str | None) -> list[str]:
    text = normalize_space(value)
    if not text:
        return []
    tokens = {text}
    tokens.add(re.sub(r"(省|市|县|区|自治州|地区|盟)$", "", text))
    return [token for token in sorted(tokens, key=len, reverse=True) if token]


def _extract_landmark_region(query: str) -> str | None:
    for landmark in KNOWN_LANDMARK_GEO:
        if landmark in query:
            return landmark
    match = re.search(r"([\u4e00-\u9fff]{2,12}(?:雪山|景区|风景区|山|湖|湿地|公园|港|机场))", query)
    return match.group(1) if match else None


def _string_or_none(value: Any) -> str | None:
    if value is None:
        return None
    text = normalize_space(str(value))
    if not text or text.lower() in {"null", "none", "unknown", "n/a"} or text in {"未限定", "不限", "无", "未明确"}:
        return None
    return text


def _parse_iso_date(value: Any, fallback: date | None) -> date | None:
    text = _string_or_none(value)
    if not text:
        return fallback
    try:
        return date.fromisoformat(text)
    except ValueError:
        return fallback


def _coerce_frequency(value: Any) -> str | None:
    text = _string_or_none(value)
    if not text:
        return None
    text = text.lower()
    return text if text in ALLOWED_FREQUENCIES else None


def _coerce_weekday(value: Any) -> str | None:
    text = _string_or_none(value)
    if not text:
        return None
    text = text.lower()
    return text if text in ALLOWED_WEEKDAYS else None


def _coerce_send_time(value: Any) -> str | None:
    text = _string_or_none(value)
    if not text:
        return None
    try:
        hour_text, minute_text = text.split(":", 1)
        hour = int(hour_text)
        minute = int(minute_text)
    except (TypeError, ValueError):
        return None
    if 0 <= hour <= 23 and 0 <= minute <= 59:
        return f"{hour:02d}:{minute:02d}"
    return None


def _coerce_positive_int(value: Any) -> int | None:
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        return None
    return parsed if parsed > 0 else None


def _coerce_month_day(value: Any) -> int | None:
    day = _coerce_positive_int(value)
    if day and 1 <= day <= 31:
        return day
    return None


def _coerce_confidence(value: Any) -> float:
    try:
        confidence = float(value)
    except (TypeError, ValueError):
        return 0.0
    return max(0.0, min(1.0, confidence))


def _coerce_steps(value: Any, intent: QueryIntent | None = None) -> list[AgentStep]:
    if not isinstance(value, list):
        return _default_success_steps(intent)
    steps: list[AgentStep] = []
    default_names = ["Extractor", "GeoNormalizer", "ScheduleParser", "Verifier"]
    for item in value:
        if isinstance(item, str):
            name = default_names[len(steps)] if len(steps) < len(default_names) else "Step"
            steps.append(AgentStep(name, "完成", normalize_space(item)))
            continue
        if not isinstance(item, dict):
            continue
        name = normalize_space(str(item.get("name") or "Step"))
        status = normalize_space(str(item.get("status") or "完成"))
        detail = normalize_space(str(item.get("detail") or "模型已完成该步骤。"))
        steps.append(AgentStep(name, status, detail))
    return steps or _default_success_steps(intent)


def _default_success_steps(intent: QueryIntent | None = None) -> list[AgentStep]:
    if intent:
        geo = intent.district or intent.city or intent.province or intent.region or "未限定"
        frequency = intent.frequency or "未设置"
        return [
            AgentStep("Extractor", "完成", f"模型识别业务主题词：{intent.keyword}。"),
            AgentStep("GeoNormalizer", "完成", f"模型归一化查询地区：{geo}。"),
            AgentStep(
                "ScheduleParser",
                "完成",
                f"时间范围：{intent.start_date.isoformat()} 至 {intent.end_date.isoformat()}；频率：{frequency}。",
            ),
            AgentStep("Verifier", "完成", "本地已校验 JSON、日期、频率和地区字段。"),
        ]
    return [
        AgentStep("Extractor", "完成", "模型已提取主题、关键词和查询意图。"),
        AgentStep("GeoNormalizer", "完成", "模型已尝试归一化行政区划。"),
        AgentStep("ScheduleParser", "完成", "模型已解析时间范围和频率。"),
        AgentStep("Verifier", "完成", "本地校验已通过。"),
    ]


def _coerce_warnings(value: Any) -> list[str]:
    if not isinstance(value, list):
        return []
    return [normalize_space(str(item)) for item in value if normalize_space(str(item))]
