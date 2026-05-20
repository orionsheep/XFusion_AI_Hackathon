"""News / 舆情 endpoints."""
from __future__ import annotations

from typing import Any

from ..http import Client


CAPI = "capi.tianyancha.com"


def company_news(
    c: Client, gid: str, page_num: int = 1, page_size: int = 10,
    keyword: str = "", sentiment: str = "", start_time: str = "", end_time: str = "",
) -> Any:
    body = {
        "id": gid, "pn": page_num, "ps": page_size,
        "keyword": keyword, "sentiment": sentiment,
        "startTime": start_time, "endTime": end_time,
    }
    r = c.call("POST", CAPI, "/cloud-yq-news/company/detail/publicmsg/news/webSimple/v2", body=body)
    return (r.data or {}).get("data")


def hot_news(c: Client, gid: str, ctype: int = 0) -> Any:
    r = c.call("GET", CAPI, "/cloud-yq-news/company/detail/publicmsg/news/hot", params={"id": gid, "type": ctype})
    return (r.data or {}).get("data")


def sentiment_ratio(c: Client, gid: str, hid: str = "", oid: str = "") -> Any:
    r = c.call("GET", CAPI, "/cloud-yq-news/company/detail/publicmsg/news/sentiment/ratio", params={
        "gid": gid, "hid": hid, "oid": oid,
    })
    return (r.data or {}).get("data")


def sentiment_trend(c: Client, gid: str, hid: str = "", oid: str = "") -> Any:
    r = c.call("GET", CAPI, "/cloud-yq-news/company/detail/publicmsg/news/sentiment/trend", params={
        "gid": gid, "hid": hid, "oid": oid,
    })
    return (r.data or {}).get("data")


def related_top_companies(c: Client, gid: str, hid: str = "", oid: str = "") -> Any:
    r = c.call("GET", CAPI, "/cloud-yq-news/company/detail/publicmsg/news/related/top/companies", params={
        "gid": gid, "hid": hid, "oid": oid,
    })
    return (r.data or {}).get("data")


def human_news(
    c: Client, hgid: str, cgid: str, page_num: int = 1, page_size: int = 10,
    keyword: str = "", sentiment: str = "", start_time: str = "", end_time: str = "",
) -> Any:
    body = {
        "humanGraphId": hgid, "humanCompanyGraphId": cgid,
        "pn": page_num, "ps": page_size,
        "keyword": keyword, "sentiment": sentiment,
        "startTime": start_time, "endTime": end_time,
    }
    r = c.call("POST", CAPI, "/cloud-yq-news/human/news/list/v2", body=body)
    return (r.data or {}).get("data")


def news_flash(c: Client, ctype: int = 2, page_size: int = 10, cursor: str = "") -> Any:
    r = c.call("GET", CAPI, "/op-content-platform/news/flash/list", params={
        "type": ctype, "pageSize": page_size, "cursor": cursor,
    })
    return (r.data or {}).get("data")
