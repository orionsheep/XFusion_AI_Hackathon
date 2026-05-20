"""Historical data endpoints (历史信息)."""
from __future__ import annotations

from typing import Any

from ..http import Client


CAPI = "capi.tianyancha.com"


def commerce_info(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI,
               "/cloud-history-information/historyCompanyBackground/industrialCommercialInformationV2",
               params={"cid": gid})
    return (r.data or {}).get("data")


def officer(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-history-information/historyCompanyBackground/officerForWeb",
               params={"gid": gid, "pageSize": page_size, "pageNum": page_num})
    return (r.data or {}).get("data")


def staff(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-history-information/historyCompanyBackground/staffMirror/list",
               params={"gid": gid})
    return (r.data or {}).get("data")


def shareholder_mirror(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-history-information/historyCompanyBackground/web/shareHolderMirror/list",
               params={"gid": gid})
    return (r.data or {}).get("data")


def foreign_investment(c: Client, gid: str, page_num: int = 1, page_size: int = 10, benefit: int = 1) -> Any:
    body = {"gid": gid, "pageSize": page_size, "pageNum": page_num, "benefitSharesType": benefit}
    r = c.call("POST", CAPI, "/cloud-history-information/historyCompanyBackground/foreignInvestment/v3", body=body)
    return (r.data or {}).get("data")


def lawsuit_with_label(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    body = {"id": gid, "pageSize": page_size, "pageNum": page_num, "sortField": [], "sortDirect": []}
    r = c.call("POST", CAPI, "/cloud-history-information/historyJudicialRisk/lawsuitWithLabelV1", body=body)
    return (r.data or {}).get("data")


def court_registers(c: Client, gid: str, page_num: int = 1, page_size: int = 10, history: int = 1) -> Any:
    body = {"gid": gid, "id": gid, "history": history, "cgid": gid, "pageSize": page_size, "pageNum": page_num}
    r = c.call("POST", CAPI, "/cloud-history-information/judicialRisk/courtRegisters", body=body)
    return (r.data or {}).get("data")


def hearing_announcement(
    c: Client, gid: str, page_num: int = 1, page_size: int = 10,
    case_reason: str = "-100", identity: str = "-100", sort_type: str = "", full_search: str = "",
) -> Any:
    r = c.call("GET", CAPI, "/cloud-history-information/historyJudicialRisk/hearingAnnouncement", params={
        "gid": gid, "id": gid, "pageSize": page_size, "pageNum": page_num,
        "sortType": sort_type, "casereason": case_reason, "identity": identity, "fullSearchText": full_search,
    })
    return (r.data or {}).get("data")


def executed_person(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-history-information/historyJudicialRisk/executedPerson", params={
        "id": gid, "pageNum": page_num, "pageSize": page_size,
    })
    return (r.data or {}).get("data")


def human_legal_person(c: Client, hgid: str, cgid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-history-information/historyHumanJudicialRisk/legalPerson", params={
        "hgid": hgid, "cgid": cgid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def human_holder(c: Client, hgid: str, cgid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-history-information/historyHumanJudicialRisk/holder", params={
        "hgid": hgid, "cgid": cgid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def human_officer(c: Client, hgid: str, cgid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-history-information/historyHumanJudicialRisk/officer", params={
        "hgid": hgid, "cgid": cgid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def human_all_positions(c: Client, hgid: str, cgid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-history-information/historyHumanJudicialRisk/allHistoryPositions", params={
        "hgid": hgid, "cgid": cgid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")
