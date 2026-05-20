"""Company basic-info endpoints."""
from __future__ import annotations

from typing import Any

from ..http import Client


CAPI = "capi.tianyancha.com"
NAPI = "napi-huawei.tianyancha.com"


def detail(c: Client, gid: str) -> Any:
    """Main company detail (company/human/listed merge). Returns appComIcV4 payload."""
    r = c.call("GET", NAPI, f"/services/v3/t/details/appComIcV4/{gid}")
    return (r.data or {}).get("data", r.data)


def base_info_v5(c: Client, gid: str) -> Any:
    r = c.call("GET", NAPI, f"/services/v3/t/common/baseinfoV5/{gid}.json")
    return (r.data or {}).get("data", r.data)


def realtime(c: Client, gid: str) -> Any:
    r = c.call("GET", NAPI, f"/services/v3/realtime/updatetime/{gid}.json")
    return (r.data or {}).get("data", r.data)


def info(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-newdim/company/info", params={"gid": gid})
    return (r.data or {}).get("data", r.data)


def important_info(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-company-background/assetTrans/showImportantInfo", params={"gid": gid})
    return (r.data or {}).get("data")


def financial_clues(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-company-background/company/financialClues/overview", params={"gid": gid})
    return (r.data or {}).get("data")


def peer_analysis(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-company-background/company/peer/analysis", params={"companyGid": gid})
    return (r.data or {}).get("data")


def atlas(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-facade/company/atlas/list", params={"gid": gid})
    return (r.data or {}).get("data")


def suspected_related(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/tyc-enterprise-graph/ei/get/suspected/list", params={
        "companyId": gid, "pageNum": page_num, "pageSize": page_size,
    })
    return (r.data or {}).get("data")


def phone_list(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-other-information/companyinfo/companyPhoneList", params={"gid": gid})
    return (r.data or {}).get("data")


def pv(c: Client, gid: str) -> Any:
    r = c.call("GET", NAPI, "/services/v3/expanse/pv/company", params={"id": gid})
    return (r.data or {}).get("data", r.data)


def claim_year_check(c: Client, gid: str) -> Any:
    r = c.call("GET", NAPI, "/services/v3/claim/year/check/company", params={"graphId": gid})
    return (r.data or {}).get("data", r.data)


def banner(c: Client) -> Any:
    r = c.call("GET", CAPI, "/cloud-newdim/company/banner.json")
    return (r.data or {}).get("data")
