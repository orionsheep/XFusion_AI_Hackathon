"""Input resolution: turn user-supplied strings into gids.

Accepted forms for company gid:
- "869659751" — already a gid (pure digits)
- "https://www.tianyancha.com/company/869659751"
- "https://www.tianyancha.com/company/869659751/past"
- "www.tianyancha.com/company/869659751"
- "tianyancha.com/company/869659751"
- "江苏东华测试技术股份有限公司" — name → will hit search API

Accepted forms for human hgid+cgid:
- ("2350585864", "2350585863") — pair of gids
- "https://www.tianyancha.com/human/2350585864-c2350585863" → (2350585864, 2350585863)
- "2350585864-c2350585863" → same
"""
from __future__ import annotations

import re
from typing import Optional, Tuple

from .errors import NotFoundError, UsageError
from .logger import log


_GID_DIGITS = re.compile(r"^\d{4,}$")
_COMPANY_URL = re.compile(r"/company/(\d+)", re.I)
_HUMAN_URL = re.compile(r"/human/(\d+)-c(\d+)", re.I)
_GROUP_URL = re.compile(r"/group/(\d+)/(\w+)", re.I)


def looks_like_gid(s: str) -> bool:
    return bool(_GID_DIGITS.match(s or ""))


def resolve_company_gid(client, hint: str) -> str:
    """Convert any user-provided string to a numeric company gid.

    Order:
    1. Pure digits → return as-is
    2. URL containing /company/<digits> → extract
    3. Call `cloud-tempest/search/suggest/company/main` to autocomplete
    4. Raise NotFoundError if still no match
    """
    if not hint:
        raise UsageError("empty input")
    # 1. raw gid
    if looks_like_gid(hint):
        return hint
    # 2. URL extraction
    m = _COMPANY_URL.search(hint)
    if m:
        return m.group(1)
    # 3. Try suggest API
    if client is not None:
        try:
            from .api import search as search_api
            res = search_api.suggest(client, hint)
            gid = _first_company_gid(res)
            if gid:
                log.info(f"resolved '{hint}' → gid={gid}")
                return gid
        except Exception as e:
            log.warn(f"suggest failed: {e}")
        # 4. HTML search fallback
        try:
            from .api import search as search_api
            html = search_api.company_search_html(client, hint)
            m = re.search(r'company/(\d+)"[^>]*>[^<]*?' + re.escape(hint[:10]), html)
            if not m:
                m = re.search(r'company/(\d+)"', html)
            if m:
                gid = m.group(1)
                log.info(f"resolved '{hint}' via HTML → gid={gid}")
                return gid
        except Exception as e:
            log.warn(f"HTML search failed: {e}")
    raise NotFoundError(
        f"未能将输入 '{hint}' 解析为 gid。请直接提供数字 gid 或公司详情页 URL。",
    )


def resolve_human(client, hgid: str, cgid: str = "") -> Tuple[str, str]:
    """Convert various inputs to (hgid, cgid)."""
    # URL like /human/2350585864-c2350585863
    m = _HUMAN_URL.search(hgid or "")
    if m:
        return m.group(1), m.group(2)
    # Dash form like "2350585864-c2350585863"
    m = re.match(r"^(\d+)-c(\d+)$", (hgid or "").strip())
    if m:
        return m.group(1), m.group(2)
    if looks_like_gid(hgid) and looks_like_gid(cgid):
        return hgid, cgid
    raise UsageError(
        f"无法解析 human 参数 hgid='{hgid}' cgid='{cgid}'。"
        "支持: 'https://www.tianyancha.com/human/<hgid>-c<cgid>' 或两个数字参数",
    )


def _first_company_gid(suggest_result) -> Optional[str]:
    """Walk suggest response and extract the first company graphId."""
    if not suggest_result:
        return None
    if isinstance(suggest_result, dict):
        for key in (
            "companySuggestList", "companyList", "list", "items", "results", "data",
        ):
            if key in suggest_result and isinstance(suggest_result[key], list):
                gid = _first_company_gid(suggest_result[key])
                if gid:
                    return gid
    if isinstance(suggest_result, list):
        for item in suggest_result:
            if isinstance(item, dict):
                gid = (
                    item.get("graphId")
                    or item.get("gid")
                    or item.get("id")
                    or item.get("companyGid")
                )
                if gid:
                    return str(gid)
    return None
