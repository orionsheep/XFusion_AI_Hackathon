"""Judicial risk / lawsuit / court endpoints."""
from __future__ import annotations

from typing import Any

from ..http import Client


CAPI = "capi.tianyancha.com"


def case_list(
    c: Client,
    gid: str,
    page_num: int = 1,
    page_size: int = 10,
    case_type: str = "-100",
    case_reason: str = "-100",
    trial_procedure: str = "-100",
    case_identity: str = "-100",
    case_tag: str = "-100",
    dispute_object_gid: str = "-100",
    case_location: str = "-100",
    year: str = "-100",
    full_search: str = "",
    need_filter: int = 1,
    is_same_serial_case_agg: int = 1,
    case_title_id: str = "",
    source: str = "",
) -> Any:
    body = {
        "gid": gid,
        "pageSize": page_size,
        "pageNum": page_num,
        "caseType": case_type,
        "caseReason": case_reason,
        "trialProcedure": trial_procedure,
        "caseIdentity": case_identity,
        "caseTag": case_tag,
        "disputeObjectGid": dispute_object_gid,
        "caseLocation": case_location,
        "year": year,
        "fullSearchText": full_search,
        "needFilter": need_filter,
        "isSameSerialCaseAgg": is_same_serial_case_agg,
        "caseTitleId": case_title_id,
        "source": source,
    }
    r = c.call("POST", CAPI, "/cloud-judicial-risk/judicialCase/list/v2", body=body)
    return (r.data or {}).get("data")


def case_analysis(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-judicial-risk/judicialCase/analysisInfo/v2", params={"cgid": gid})
    return (r.data or {}).get("data")


def _case_distribute(c: Client, segment: str, gid: str, extra: dict | None = None) -> Any:
    params = {"cgid": gid}
    if extra:
        params.update(extra)
    r = c.call("GET", CAPI, f"/cloud-judicial-risk/judicialCase/{segment}/distribute/v2", params=params)
    return (r.data or {}).get("data")


def case_num_distribute(c: Client, gid: str) -> Any:
    return _case_distribute(c, "caseNum", gid)


def case_amount_distribute(c: Client, gid: str) -> Any:
    return _case_distribute(c, "caseAmount", gid)


def case_trends_distribute(c: Client, gid: str) -> Any:
    return _case_distribute(c, "caseTrends", gid)


def case_identity_distribute(c: Client, gid: str) -> Any:
    return _case_distribute(c, "identity", gid)


def case_type_distribute(c: Client, gid: str) -> Any:
    return _case_distribute(c, "caseType", gid)


def case_reason_distribute(c: Client, gid: str) -> Any:
    return _case_distribute(c, "caseReason", gid)


def case_location_distribute(c: Client, gid: str) -> Any:
    return _case_distribute(c, "caseLocation", gid)


def case_entity(c: Client, gid: str, case_identity: int = 1) -> Any:
    r = c.call("GET", CAPI, "/cloud-judicial-risk/judicialCase/entityinfo", params={
        "cgid": gid, "caseIdentity": case_identity,
    })
    return (r.data or {}).get("data")


def litigation_related_list(
    c: Client,
    gid: str,
    page_num: int = 1,
    page_size: int = 10,
    subject_type: str = "",
    relation_type: str = "",
    full_search: str = "",
) -> Any:
    r = c.call("GET", CAPI, "/cloud-judicial-risk/litigationRelated/list/v2", params={
        "gid": gid,
        "pageSize": page_size,
        "pageNum": page_num,
        "subjectType": subject_type,
        "relationType": relation_type,
        "fullSearchText": full_search,
    })
    return (r.data or {}).get("data")


def litigation_identity_dist(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-judicial-risk/litigationRelated/identity/distribute/v2", params={"gid": gid})
    return (r.data or {}).get("data")


def litigation_subject_type_dist(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-judicial-risk/litigationRelated/subjectType/distribute/v2", params={"gid": gid})
    return (r.data or {}).get("data")


def litigation_reason_dist(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-judicial-risk/litigationRelated/caseReason/distribute/v2", params={"gid": gid})
    return (r.data or {}).get("data")


def court_notice(c: Client, gid: str, page_num: int = 1, page_size: int = 10, sort_type: str = "", full_search: str = "") -> Any:
    r = c.call("GET", CAPI, "/cloud-judicial-risk/risk/courtNotice", params={
        "gid": gid, "id": gid, "pageSize": page_size, "pageNum": page_num,
        "sortType": sort_type, "fullSearchText": full_search,
    })
    return (r.data or {}).get("data")


def court_register(c: Client, gid: str, page_num: int = 1, page_size: int = 10, history: int = 0) -> Any:
    r = c.call("GET", CAPI, "/cloud-judicial-risk/risk/getCourtRegister", params={
        "gid": gid, "id": gid, "history": history, "cgid": gid,
        "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def court_announcement(c: Client, gid: str, page_num: int = 1, page_size: int = 10, history: int = 1) -> Any:
    body = {
        "gid": gid,
        "history": history,
        "cgid": gid,
        "pageSize": page_size,
        "pageNum": page_num,
    }
    r = c.call("POST", CAPI, "/cloud-judicial-risk/company/courtAnnouncement", body=body)
    return (r.data or {}).get("data")


def lawsuit_v1(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    body = {
        "gid": gid,
        "pageSize": page_size,
        "pageNum": page_num,
        "sortField": [],
        "sortDirect": [],
    }
    r = c.call("POST", CAPI, "/cloud-judicial-risk/risk/lawsuitV1", body=body)
    return (r.data or {}).get("data")


def lawsuit_statistic(c: Client, gid: str, history: bool = False) -> Any:
    body = {"gid": gid, "history": history}
    r = c.call("POST", CAPI, "/cloud-judicial-risk/judicial/lawsuit/statistic", body=body)
    return (r.data or {}).get("data")


def have_risk_permission(c: Client, gid: str, ctype: int = 1) -> Any:
    r = c.call("GET", CAPI, "/tyc-risk/services/v3/risk/havePermission", params={"type": ctype, "cid": gid})
    return (r.data or {}).get("data", r.data)
