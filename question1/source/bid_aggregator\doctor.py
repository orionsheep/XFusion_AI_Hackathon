from __future__ import annotations

from datetime import date, timedelta
import importlib.util
import os
from typing import Any
import warnings

warnings.filterwarnings("ignore", message="urllib3 v2 only supports OpenSSL")

import requests

from .config import RECOMMENDED_MODELS, load_config, resolve_llm_api_key


REQUIRED_DEPENDENCIES = [
    "requests",
    "beautifulsoup4",
    "lxml",
    "python-docx",
    "APScheduler",
    "fastapi",
    "uvicorn",
    "python-multipart",
    "httpx",
    "pytest",
    "trafilatura",
]

DEPENDENCY_IMPORTS = {
    "beautifulsoup4": "bs4",
    "python-docx": "docx",
    "APScheduler": "apscheduler",
    "python-multipart": "multipart",
}

SOURCE_PROFILES = [
    {"source": "中国招标投标公共服务平台", "kind": "public", "recommended": True, "role": "主演示公开源"},
    {"source": "中国采购与招标网", "kind": "public", "recommended": True, "role": "商业兜底公开源"},
    {"source": "剑鱼标讯（登录态）", "kind": "login", "recommended": True, "role": "登录态评分源"},
    {"source": "采招网（登录态）", "kind": "login", "recommended": True, "role": "第二登录态兜底源"},
    {"source": "中国政府采购网", "kind": "public", "recommended": False, "role": "国家官方公开源，反爬时静态兜底"},
    {"source": "安徽政府采购网", "kind": "public", "recommended": False, "role": "省级官方政采云源"},
    {"source": "浙江政府采购网", "kind": "public", "recommended": False, "role": "省级官方政采云源"},
    {"source": "上海政府采购网", "kind": "public", "recommended": False, "role": "省级官方政采云源"},
    {"source": "全国公共资源交易平台", "kind": "public", "recommended": False, "role": "国家官方公开源"},
]

MIN_SUCCESSFUL_SOURCE_SMOKE = 3


def run_doctor(
    *,
    config_path: str = "config.json",
    smoke: bool = False,
    source_smoke: bool = False,
    timeout: int | None = None,
) -> dict[str, Any]:
    config = load_config(config_path)
    request_timeout = int(timeout or config.get("request_timeout", 20))
    dependencies = _check_dependencies()
    llm = _check_llm(config, smoke=smoke, timeout=request_timeout)
    cookies = _check_cookies(config)
    sources = _check_sources(config, smoke=source_smoke, timeout=request_timeout)
    recommendations = _recommendations(dependencies, llm, cookies, sources)
    status = "ok" if not recommendations else "warning"
    return {
        "status": status,
        "dependencies": dependencies,
        "llm": llm,
        "cookies": cookies,
        "sources": sources,
        "recommendations": recommendations,
    }


def _check_dependencies() -> list[dict[str, Any]]:
    checks: list[dict[str, Any]] = []
    for package in REQUIRED_DEPENDENCIES:
        module_name = DEPENDENCY_IMPORTS.get(package, package.replace("-", "_"))
        checks.append({"package": package, "module": module_name, "ok": importlib.util.find_spec(module_name) is not None})
    return checks


def _check_llm(config: dict, *, smoke: bool, timeout: int) -> dict[str, Any]:
    llm_config = config.get("llm", {}) or {}
    api_key_env = llm_config.get("api_key_env", "HACKATHON_API_KEY")
    api_key, api_key_source = resolve_llm_api_key(config)
    if api_key_source == "XFUSION_API_KEY":
        api_key_env = "XFUSION_API_KEY"
    payload: dict[str, Any] = {
        "enabled": bool(llm_config.get("enabled", False)) and bool(api_key),
        "base_url": str(llm_config.get("base_url", "http://218.28.9.108:50053/v1")).rstrip("/"),
        "model": llm_config.get("model", "kimi-k2.6"),
        "recommended_models": RECOMMENDED_MODELS,
        "api_key_env": api_key_env,
        "api_key_configured": bool(api_key),
        "api_key_source": api_key_source,
        "endpoint_checked": smoke,
        "endpoint_reachable": None,
        "status": "not-checked",
        "message": "未执行网络体检。",
    }
    if not smoke:
        return payload

    try:
        headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
        response = requests.get(f"{payload['base_url']}/models", headers=headers, timeout=timeout)
        payload["http_status"] = response.status_code
        payload["endpoint_reachable"] = response.status_code in {200, 401, 403}
        if response.status_code == 200:
            payload["status"] = "ready" if api_key else "reachable"
            payload["message"] = "模型端点可访问。"
        elif response.status_code in {401, 403} and api_key:
            payload["status"] = "auth-failed"
            payload["message"] = "模型端点可访问，但当前 API Key 未通过认证。"
        elif response.status_code in {401, 403}:
            payload["status"] = "reachable-auth-required"
            payload["message"] = "模型端点可访问，未配置 API Key 时返回认证错误。"
        else:
            payload["status"] = "unexpected-status"
            payload["message"] = f"模型端点返回非预期状态码 {response.status_code}。"
    except Exception as exc:  # pragma: no cover - local network varies.
        payload["endpoint_reachable"] = False
        payload["status"] = "unreachable"
        payload["message"] = f"{type(exc).__name__}: {exc}"
    return payload


def _check_cookies(config: dict) -> dict[str, dict[str, Any]]:
    cookies = config.get("login_cookies", {}) or {}
    return {
        "jianyu360": _cookie_status(
            bool(cookies.get("jianyu360", "")),
            "JIANYU_COOKIE" if os.getenv("JIANYU_COOKIE") else "config.json",
            "已配置剑鱼标讯 Cookie，可用于登录态来源演示。",
            "未配置剑鱼标讯 Cookie；需用本人账号登录后设置 JIANYU_COOKIE 或 config.local.json。",
        ),
        "bidcenter": _cookie_status(
            bool(cookies.get("bidcenter", "")),
            "BIDCENTER_COOKIE" if os.getenv("BIDCENTER_COOKIE") else "config.json",
            "已配置采招网 Cookie，可用于第二个登录态来源演示。",
            "未配置采招网 Cookie；可用本人账号登录后设置 BIDCENTER_COOKIE 或 config.local.json。",
        ),
    }


def _cookie_status(configured: bool, source: str, configured_message: str, missing_message: str) -> dict[str, Any]:
    return {
        "configured": configured,
        "status": "configured" if configured else "missing",
        "source": source if configured else "",
        "message": configured_message if configured else missing_message,
    }


def _check_sources(config: dict, *, smoke: bool, timeout: int) -> list[dict[str, Any]]:
    cookies = config.get("login_cookies", {}) or {}
    results: list[dict[str, Any]] = []
    for profile in SOURCE_PROFILES:
        item = dict(profile)
        item["smoke_checked"] = smoke
        item["smoke_status"] = "skipped"
        item["message"] = "未执行网络 smoke；运行 python main.py doctor 可进行现场体检。"
        if profile["kind"] == "login":
            cookie_name = "jianyu360" if profile["source"].startswith("剑鱼") else "bidcenter"
            item["authenticated"] = bool(cookies.get(cookie_name, ""))
            if not item["authenticated"]:
                item["smoke_status"] = "login-needed"
                item["message"] = "未配置 Cookie，登录态来源会在抓取时跳过但不阻断报告。"
        if smoke:
            item.update(_source_smoke(profile["source"], timeout=timeout, cookies=cookies))
        results.append(item)
    return results


def _source_smoke(source: str, *, timeout: int, cookies: dict[str, str]) -> dict[str, Any]:
    today = date.today()
    try:
        if source == "中国招标投标公共服务平台":
            response = requests.get(
                "https://bulletin.cebpubservice.com/xxfbcmses/search/bulletin.html",
                params={"searchDate": (today - timedelta(days=30)).isoformat(), "dates": "30", "word": "软件", "categoryId": "88", "showStatus": "1", "page": "1"},
                timeout=timeout,
                verify=False,
            )
            return _http_smoke_result(response.status_code, success_text="公开列表页可访问。")
        if source == "中国采购与招标网":
            response = requests.post("https://www.chinabidding.com/search/proj.htm", data={"fullText": "软件", "poClass": "BidNotice"}, timeout=timeout)
            return _http_smoke_result(response.status_code, success_text="公开搜索表单可访问。")
        if source == "剑鱼标讯（登录态）":
            cookie = cookies.get("jianyu360", "")
            if not cookie:
                return {"smoke_checked": True, "smoke_status": "login-needed", "message": "未配置 Cookie，无法验证登录态来源。", "authenticated": False}
            response = requests.get("https://www.jianyu360.cn/jylab/supsearch/index.html", params={"keywords": "软件", "searchType": "bid", "page": "1"}, headers={"Cookie": cookie}, timeout=timeout)
            return _http_smoke_result(response.status_code, success_text="登录态搜索页已响应。", authenticated=True)
        if source == "采招网（登录态）":
            cookie = cookies.get("bidcenter", "")
            if not cookie:
                return {"smoke_checked": True, "smoke_status": "login-needed", "message": "未配置 Cookie，无法验证登录态来源。", "authenticated": False}
            response = requests.get(
                "https://m.bidcenter.com.cn/JsonHandler/SearchHandler.aspx",
                params={"page": "1", "pagesize": "3", "diqu": "0", "keywords": "%E8%BD%AF%E4%BB%B6", "type": "", "time": "11", "fanwei": "0", "moshi": "0", "sort": "0"},
                headers={"Cookie": cookie, "Referer": "https://m.bidcenter.com.cn/search.html"},
                timeout=timeout,
                verify=False,
            )
            return _http_smoke_result(response.status_code, success_text="登录态 JSON 搜索接口已响应。", authenticated=True)
        if source == "中国政府采购网":
            response = requests.get("https://www.ccgp.gov.cn/cggg/dfgg/index.htm", timeout=timeout)
            return _http_smoke_result(response.status_code, success_text="静态公告兜底页可访问。")
        if source in {"安徽政府采购网", "浙江政府采购网", "上海政府采购网"}:
            return {"smoke_checked": True, "smoke_status": "skipped", "message": "省级政采云源在抓取链路中按地区动态验证。"}
        if source == "全国公共资源交易平台":
            response = requests.post(
                "https://www.ggzy.gov.cn/information/pubTradingInfo/getTradList",
                data={"SOURCE_TYPE": "1", "DEAL_TIME": "02", "FINDTXT": "软件", "PAGENUMBER": "1"},
                headers={"Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "Referer": "https://www.ggzy.gov.cn/deal/dealList.html", "Origin": "https://www.ggzy.gov.cn", "X-Requested-With": "XMLHttpRequest"},
                timeout=timeout,
                verify=False,
            )
            return _http_smoke_result(response.status_code, success_text="公开接口已响应。")
    except Exception as exc:  # pragma: no cover - local network varies.
        return {"smoke_checked": True, "smoke_status": "failed", "message": f"{type(exc).__name__}: {exc}"}
    return {"smoke_checked": True, "smoke_status": "unknown", "message": "未配置 smoke 检查。"}


def _http_smoke_result(status_code: int, *, success_text: str, authenticated: bool | None = None) -> dict[str, Any]:
    ok = 200 <= status_code < 400
    result: dict[str, Any] = {
        "smoke_checked": True,
        "smoke_status": "success" if ok else "failed",
        "http_status": status_code,
        "message": success_text if ok else f"HTTP 状态码 {status_code}，抓取时会失败隔离。",
    }
    if authenticated is not None:
        result["authenticated"] = authenticated
    return result


def _recommendations(dependencies: list[dict[str, Any]], llm: dict[str, Any], cookies: dict[str, dict[str, Any]], sources: list[dict[str, Any]]) -> list[str]:
    recommendations: list[str] = []
    missing = [item["package"] for item in dependencies if not item["ok"]]
    if missing:
        recommendations.append("补装依赖：" + "、".join(missing))
    if not llm["api_key_configured"]:
        recommendations.append("设置 HACKATHON_API_KEY，或在本地 config.local.json 的 llm.api_key 中配置 Key 后启用比赛模型 Agent 摘要。")
    elif llm.get("status") == "auth-failed":
        recommendations.append("检查 HACKATHON_API_KEY/XFUSION_API_KEY 是否为比赛现场分配的有效 Key。")
    if not cookies["jianyu360"]["configured"]:
        recommendations.append("设置 JIANYU_COOKIE 或 config.local.json 的 login_cookies.jianyu360，以完成剑鱼登录态来源演示。")
    if not cookies["bidcenter"]["configured"]:
        recommendations.append("设置 BIDCENTER_COOKIE 或 config.local.json 的 login_cookies.bidcenter，以完成采招网第二登录态来源演示。")

    checked_sources = [source for source in sources if source.get("smoke_checked")]
    if not checked_sources:
        return recommendations

    successful_sources = [source for source in checked_sources if source.get("smoke_status") == "success"]
    failed_sources = [source for source in checked_sources if source.get("smoke_status") == "failed"]
    if len(successful_sources) < MIN_SUCCESSFUL_SOURCE_SMOKE:
        recommendations.append(
            "真实来源体检仅有 "
            f"{len(successful_sources)} 个来源可直接访问"
            f"（{_source_names(successful_sources) or '无'}），"
            f"低于比赛多源展示建议的至少 {MIN_SUCCESSFUL_SOURCE_SMOKE} 个；"
            "演示前请优先恢复一个公开源或登录态源。"
        )

    login_failures = [source for source in failed_sources if source.get("kind") == "login"]
    if login_failures:
        recommendations.append(
            "登录态来源体检失败："
            f"{_source_names(login_failures)}。"
            "演示前刷新 Cookie、确认账号仍可搜索；失败源会被隔离，但不能计入可用来源。"
        )

    blocked_sources = [
        source
        for source in failed_sources
        if source.get("http_status") == 403 or "403" in str(source.get("message", ""))
    ]
    if blocked_sources:
        recommendations.append(
            "以下来源返回 403："
            f"{_source_names(blocked_sources)}。"
            "这通常是目标站点拒绝当前网络、请求头或登录态；公开源可换网络/稍后重试，登录态源优先刷新 Cookie。"
        )

    proxy_sources = [
        source
        for source in failed_sources
        if "proxyerror" in str(source.get("message", "")).lower()
        or "proxy" in str(source.get("message", "")).lower()
        or "代理" in str(source.get("message", ""))
    ]
    if proxy_sources:
        recommendations.append(
            "以下来源存在网络代理连接问题："
            f"{_source_names(proxy_sources)}。"
            "请检查现场网络代理、VPN 或出口限制；若仍失败，报告中应明确展示为失败来源。"
        )

    if not any(source.get("recommended") and source.get("smoke_status") == "success" for source in checked_sources):
        recommendations.append("至少保留一个主演示公开源可用；若 smoke 失败，请稍后重试或切换网络。")
    return recommendations


def _source_names(sources: list[dict[str, Any]]) -> str:
    return "、".join(str(source.get("source", "")).strip() for source in sources if source.get("source"))
