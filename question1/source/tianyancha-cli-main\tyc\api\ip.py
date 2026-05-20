"""Intellectual property endpoints (patent / trademark / copyright / ICP)."""
from __future__ import annotations

from typing import Any

from ..http import Client


CAPI = "capi.tianyancha.com"


def patent_list(
    c: Client, gid: str, page_num: int = 1, page_size: int = 10, history: int = 0,
    sort_field: str = "", sort_type: str = "-100",
) -> Any:
    r = c.call("GET", CAPI, "/cloud-intellectual-property/patent/patentListV7", params={
        "id": gid, "pageNum": page_num, "pageSize": page_size, "history": history,
        "sortField": sort_field, "sortType": sort_type,
    })
    return (r.data or {}).get("data")


def patent_stat(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-intellectual-property/patent/statistics", params={"cgid": gid})
    return (r.data or {}).get("data")


def trademark_list(
    c: Client, gid: str, page_num: int = 1, page_size: int = 10, category: str = "-100",
    full_search: str = "", sort_field: str = "", sort_type: str = "",
) -> Any:
    body = {
        "id": gid, "ps": page_size, "pn": page_num, "category": category,
        "fullSearchText": full_search, "sortField": sort_field, "sortType": sort_type,
    }
    r = c.call("POST", CAPI, "/cloud-intellectual-property/intellectualProperty/trademarkList", body=body)
    return (r.data or {}).get("data")


def trademark_stat(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-intellectual-property/trademark/statistics", params={"cgid": gid})
    return (r.data or {}).get("data")


def trademark_doc_list(
    c: Client, gid: str, page_num: int = 1, page_size: int = 10, doc_type: str = "-100", case_identity: str = "-100",
) -> Any:
    body = {
        "cgid": gid, "pageSize": page_size, "pageNum": page_num,
        "docType": doc_type, "caseIdentity": case_identity,
    }
    r = c.call("POST", CAPI, "/cloud-intellectual-property/trademark/document/list", body=body)
    return (r.data or {}).get("data")


def software_copyright(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-intellectual-property/intellectualProperty/softwareCopyrightListV2", params={
        "id": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def works_copyright(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-intellectual-property/intellectualProperty/worksCopyrightListNew", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def icp_list(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-intellectual-property/intellectualProperty/icpRecordList", params={
        "id": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")
