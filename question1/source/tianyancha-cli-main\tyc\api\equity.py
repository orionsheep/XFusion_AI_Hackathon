"""Equity / shareholders / branches / investment endpoints."""
from __future__ import annotations

from typing import Any

from ..http import Client


CAPI = "capi.tianyancha.com"


def shareholders(
    c: Client,
    gid: str,
    page_num: int = 1,
    page_size: int = 50,
    history_type: Any = None,
    benefit_shares_type: int = 1,
) -> Any:
    body = {
        "gid": gid,
        "pageSize": page_size,
        "pageNum": page_num,
        "historyType": history_type,
        "benefitSharesType": benefit_shares_type,
        "_unUseParam": 0,
    }
    r = c.call("POST", CAPI, "/cloud-company-background/companyV2/dim/holder/latest/announcement", body=body)
    return (r.data or {}).get("data")


def branches(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-company-background/company/branchList", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def invest_list(c: Client, gid: str, page_num: int = 1, page_size: int = 10, benefit_shares_type: int = 1) -> Any:
    body = {
        "gid": gid,
        "pageSize": page_size,
        "pageNum": page_num,
        "benefitSharesType": benefit_shares_type,
    }
    r = c.call("POST", CAPI, "/cloud-company-background/company/investListV2", body=body)
    return (r.data or {}).get("data")


def invest_percent_select(c: Client) -> Any:
    r = c.call("GET", CAPI, "/cloud-company-background/company/invest/percent/select")
    return (r.data or {}).get("data")


def control_companies(c: Client, gid: str, page_num: int = 1, page_size: int = 10, entity_type: int = 1) -> Any:
    body = {
        "companyGid": gid,
        "entityType": entity_type,
        "pageSize": page_size,
        "pageNum": page_num,
    }
    r = c.call("POST", CAPI, "/cloud-company-background/company/control/company/list", body=body)
    return (r.data or {}).get("data")


def actual_controller(c: Client, gid: str) -> Any:
    body = {"entityId": gid}
    r = c.call("POST", CAPI, "/cloud-company-background/company/actual/controller/list", body=body)
    return (r.data or {}).get("data")


def beneficiary(c: Client, gid: str, page_num: int = 1, page_size: int = 20) -> Any:
    r = c.call("GET", CAPI, "/cloud-equity-provider/v4/hold/final/beneficiary/list", params={
        "gid": gid, "pageNum": page_num, "pageSize": page_size,
    })
    return (r.data or {}).get("data")


def change_record(
    c: Client,
    gid: str,
    page_num: int = 1,
    page_size: int = 10,
    change_item: str = "-100",
    change_time: str = "-100",
) -> Any:
    body = {
        "gid": gid,
        "pageNum": page_num,
        "pageSize": page_size,
        "changeItem": change_item,
        "changeTime": change_time,
    }
    r = c.call("POST", CAPI, "/cloud-company-background/company/change/record", body=body)
    return (r.data or {}).get("data")


def shareholder_contribution(
    c: Client, gid: str, page_num: int = 1, page_size: int = 10, sort_field: str = "", sort_type: str = "-100"
) -> Any:
    r = c.call("GET", CAPI, "/cloud-company-background/company/shareholderContributionList", params={
        "gid": gid, "pageNum": page_num, "pageSize": page_size,
        "sortField": sort_field, "sortType": sort_type,
    })
    return (r.data or {}).get("data")


def stock_change(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-company-background/company/stockChangeInfo", params={
        "gid": gid, "pageNum": page_num, "pageSize": page_size,
    })
    return (r.data or {}).get("data")


def reg_capital_graph(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-other-information/companyinfo/reg/capital/graph", params={"companyGid": gid})
    return (r.data or {}).get("data")


def equity_permission(c: Client, gid: str) -> Any:
    r = c.call("GET", "napi-huawei.tianyancha.com", "/services/v3/structure/haveEquityPermission.json", params={"id": gid})
    return (r.data or {}).get("data", r.data)
