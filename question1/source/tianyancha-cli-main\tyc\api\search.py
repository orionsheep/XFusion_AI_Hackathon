"""Search / suggest endpoints.

Main company search uses the tianyancha.com/search HTML page which is
tricky to parse from CLI; we expose the JSON search APIs that the site
calls. `suggest` is a lightweight autocomplete.
"""
from __future__ import annotations

import json
from typing import Any
from urllib.parse import quote

from ..http import Client


CAPI = "capi.tianyancha.com"


def suggest(c: Client, keyword: str) -> Any:
    """Company name autocomplete. Returns up to 10 matches."""
    r = c.call("POST", CAPI, "/cloud-tempest/search/suggest/company/main", body={"keyword": keyword})
    d = r.data or {}
    return d.get("data", d)


def search_filters(c: Client) -> Any:
    """Available filter options shown in the search page."""
    r = c.call("POST", CAPI, "/cloud-tempest/company/search/filter/show", body={})
    return (r.data or {}).get("data")


def search_user_filter_list(c: Client) -> Any:
    r = c.call("GET", CAPI, "/cloud-tempest/company/search/user/filter/list", params={"requestSource": "suggest"})
    return (r.data or {}).get("data")


def list_settings(c: Client) -> Any:
    r = c.call("GET", CAPI, "/cloud-tempest/company/list/settings/get", params={"bizType": 1})
    return (r.data or {}).get("data")


def company_snapshot(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-tempest/services/v3/ar/company/snapshot", params={"id": gid})
    return (r.data or {}).get("data", r.data)


def company_search_html(c: Client, keyword: str, page: int = 1) -> str:
    """Fall back to scraping the HTML search page. Returns raw HTML."""
    from urllib.parse import urlencode

    params = {"key": keyword, "pageNum": page}
    r = c.call("GET", "www.tianyancha.com", "/search", params=params)
    return r.text
