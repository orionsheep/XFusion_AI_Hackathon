"""Company development endpoints (financing/team/competitors/honors)."""
from __future__ import annotations

from typing import Any

from ..http import Client


CAPI = "capi.tianyancha.com"


def financing_history(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-company-development/company/development/financinghistorylist", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def team_members(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-company-development/company/development/teammemberlist", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def competitors(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-company-development/company/development/jingpinlist", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def investors(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-company-development/company/development/investorgs", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def business_lines(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-company-development/company/development/enterprisebusinesslist", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def science_tech(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-company-development/scienceTechnology/detail", params={"gid": gid})
    return (r.data or {}).get("data")


def honors(c: Client, gid: str, page_num: int = 1, page_size: int = 10, history: int = 1) -> Any:
    body = {"cid": gid, "isHistory": history, "pageSize": page_size, "pageNum": page_num}
    r = c.call("POST", CAPI, "/cloud-company-development/company/honor/list", body=body)
    return (r.data or {}).get("data")
