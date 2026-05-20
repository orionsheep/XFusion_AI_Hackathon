"""Human (individual) endpoints."""
from __future__ import annotations

from typing import Any

from ..http import Client


CAPI = "capi.tianyancha.com"


def detail_modules(c: Client, hid: str, cid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-facade/human/detail/modules", params={"hid": hid, "cid": cid})
    return (r.data or {}).get("data")


def risk_panel(c: Client, hgid: str, cgid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-other-information/risk/humanRiskPanel", params={
        "hgid": hgid, "cgid": cgid,
    })
    return (r.data or {}).get("data")


def partner(c: Client, hid: str, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    body = {"hid": hid, "gid": gid, "pageSize": page_size, "pageNum": page_num}
    r = c.call("POST", CAPI, "/cloud-other-information/services/v3/human/partner/page", body=body)
    return (r.data or {}).get("data")


def office_detail(
    c: Client, hid: str, cid: str, page_num: int = 1, page_size: int = 10, registation_status: str = "",
) -> Any:
    body = {
        "hid": hid, "cid": cid, "registationStatus": registation_status,
        "pageSize": page_size, "pageNum": page_num,
    }
    r = c.call("POST", CAPI, "/tyc-enterprise-human-agg/humanOfficeDetail", body=body)
    return (r.data or {}).get("data")


def analysis_config(c: Client, human_name_id: str, company_id: str) -> Any:
    body = {"humanNameId": human_name_id, "companyId": company_id}
    r = c.call("POST", CAPI, "/tyc-enterprise-layout/web/human/analysis/config", body=body)
    return (r.data or {}).get("data")


def employment_all(c: Client, hgid: str, cgid: str) -> Any:
    r = c.call("GET", CAPI, "/tyc-human-query/employment/all", params={
        "hgid": hgid, "cgid": cgid,
    })
    return (r.data or {}).get("data")
