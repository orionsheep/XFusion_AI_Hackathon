"""Annual report endpoints."""
from __future__ import annotations

from typing import Any

from ..http import Client


CAPI = "capi.tianyancha.com"


def all_reports(c: Client, gid: str) -> Any:
    r = c.call("POST", CAPI, "/cloud-company-background/company/annual/report/all", body={"gid": gid})
    return (r.data or {}).get("data")


def report_detail(c: Client, gid: str, report_id: Any, page_num: int = 1, page_size: int = 100) -> Any:
    body = {
        "gid": gid,
        "pageNum": page_num,
        "pageSize": page_size,
        "reportId": report_id,
    }
    r = c.call("POST", CAPI, "/cloud-company-background/company/annual/report/detail", body=body)
    return (r.data or {}).get("data")


def report_list(c: Client, gid: str, page_num: int = 1, page_size: int = 20) -> Any:
    r = c.call("GET", CAPI, "/cloud-company-background/company/annualReportList", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")
