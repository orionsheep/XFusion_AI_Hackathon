"""Batch / bulk-lookup endpoints."""
from __future__ import annotations

from typing import Any

from ..http import Client


CAPI = "capi.tianyancha.com"


def record_list(c: Client) -> Any:
    r = c.call("GET", CAPI, "/cloud-third-party/api/v4/batch/search/import/recordList")
    return (r.data or {}).get("data")


def record_detail(c: Client, excel_id: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-third-party/api/v4/batch/search/import/recordDetail", params={"excelId": excel_id})
    return (r.data or {}).get("data")


def state(c: Client, excel_id: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-third-party/api/v4/batch/search/company/state", params={"excelId": excel_id})
    return (r.data or {}).get("data", r.data)


def example(c: Client) -> Any:
    r = c.call("GET", CAPI, "/cloud-third-party/api/v4/batch/search/company/example")
    return (r.data or {}).get("data")


def excel_list(c: Client, excel_id: str, page_num: int = 1, match_failure: bool = False) -> Any:
    body = {"excelId": excel_id, "pageNum": page_num, "matchFailure": match_failure}
    r = c.call("POST", CAPI, "/cloud-third-party/api/v4/batch/search/company/excel/list", body=body)
    return (r.data or {}).get("data")


def match_by_text(c: Client, text: str) -> Any:
    body = {"text": text}
    r = c.call("POST", CAPI, "/cloud-third-party/api/v5/batch/company/matchByFreeText", body=body)
    return (r.data or {}).get("data")


def match_result_import(
    c: Client,
    company_list: list,
    fuzzy_match: int = 0,
    non_match: int = 0,
    exact_match: int = 0,
    non_mainland: int = 0,
    duplication_name: int = 0,
    duplicates: int = 0,
) -> Any:
    body = {
        "companyList": company_list,
        "fuzzyMatchCount": fuzzy_match,
        "nonMatchCount": non_match,
        "exactMatchCount": exact_match,
        "nonMainlandCount": non_mainland,
        "duplicationNameCount": duplication_name,
        "duplicatesCount": duplicates,
    }
    r = c.call("POST", CAPI, "/cloud-third-party/api/v5/batch/company/matchResultImport", body=body)
    return (r.data or {}).get("data")


def dim_info(c: Client) -> Any:
    r = c.call("GET", CAPI, "/cloud-third-party/api/v5/batch/search/company/dimInfo")
    return (r.data or {}).get("data")


def export_fields(c: Client, excel_id: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-third-party/api/v5/batch/search/company/exportFields", params={"excelId": excel_id})
    return (r.data or {}).get("data")
