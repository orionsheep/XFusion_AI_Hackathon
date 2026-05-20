"""Listed-company endpoints (上市公司 — 20+ APIs)."""
from __future__ import annotations

from typing import Any

from ..http import Client


CAPI = "capi.tianyancha.com"


def a_share_base(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-listed-company/listed/aShareBaseInfo.json", params={"gid": gid})
    return (r.data or {}).get("data")


def stock_basic(c: Client, gid: str, bond_num: str = "", type_: str = "A股") -> Any:
    r = c.call("GET", CAPI, "/cloud-listed-company/listed/stock/basicInfo", params={
        "gid": gid, "bondNum": bond_num, "type": type_,
    })
    return (r.data or {}).get("data")


def stock_trend(c: Client, gid: str, bond_num: str = "", type_: str = "A股") -> Any:
    r = c.call("GET", CAPI, "/cloud-listed-company/listed/stock/trendDaily", params={
        "gid": gid, "bondNum": bond_num, "type": type_,
    })
    return (r.data or {}).get("data")


def sec_basic(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-listed-company/listed/getSecBasicInfo", params={
        "gid": gid, "pageSize": 10, "pageNum": 1,
    })
    return (r.data or {}).get("data")


def corp_basic(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-listed-company/listed/getCorpBasicInfo", params={
        "gid": gid, "pageSize": 10, "pageNum": "",
    })
    return (r.data or {}).get("data")


def corp_contact(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-listed-company/listed/getCorpContactInfo.json", params={
        "gid": gid, "pageSize": 10, "pageNum": "",
    })
    return (r.data or {}).get("data")


def corp_main_index(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-listed-company/listed/getCorpMainIndex.json", params={
        "gid": gid, "pageSize": 10, "pageNum": "",
    })
    return (r.data or {}).get("data")


def top_ten_holder(c: Client, gid: str, bond_num: str = "", type_: str = "1") -> Any:
    r = c.call("GET", CAPI, "/cloud-listed-company/listed/topTenHolder", params={
        "gid": gid, "type": type_, "bondNum": bond_num,
    })
    return (r.data or {}).get("data")


def holding_company(c: Client, gid: str, page_num: int = 1, page_size: int = 10, sort_type: str = "-100") -> Any:
    r = c.call("GET", CAPI, "/cloud-listed-company/listed/holdingCompany.json", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num, "sortType": sort_type,
    })
    return (r.data or {}).get("data")


def bonus(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-listed-company/listed/bonusInfo.json", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def core_theme(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-listed-company/listed/coreTheme.json", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def equity_change(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-listed-company/listed/equityChange.json", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def issue_related(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-listed-company/listed/issueRelated.json", params={"gid": gid})
    return (r.data or {}).get("data")


def share_structure(c: Client, gid: str, time: str = "") -> Any:
    r = c.call("GET", CAPI, "/cloud-listed-company/listed/shareStructure.json", params={"gid": gid, "time": time})
    return (r.data or {}).get("data")


def senior_statistic(c: Client, gid: str, ctype: int = 1) -> Any:
    r = c.call("GET", CAPI, "/cloud-listed-company/listed/seniorStatistic", params={"gid": gid, "type": ctype})
    return (r.data or {}).get("data")


def senior_executive_v2(c: Client, gid: str, page_num: int = 1, page_size: int = 10, manager_group: str = "") -> Any:
    r = c.call("GET", CAPI, "/cloud-listed-company/listed/seniorExecutiveV2", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num, "managerGroup": manager_group,
    })
    return (r.data or {}).get("data")


def no_repeat_senior(c: Client, gid: str, page_num: int = 1, page_size: int = 20) -> Any:
    r = c.call("GET", CAPI, "/cloud-listed-company/listed/noRepeatSeniorExecutive", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def announcement_list(
    c: Client, gid: str, page_num: int = 1, page_size: int = 10, stock_type: int = 1,
    categories: list[str] | None = None, year: str = "", keyword: str = "",
) -> Any:
    body = {
        "gid": gid, "pageNum": page_num, "pageSize": page_size,
        "stockType": stock_type, "categorys": categories or [""],
        "year": year, "keyword": keyword,
    }
    r = c.call("POST", CAPI, "/cloud-listed-company/listed/announcementList", body=body)
    return (r.data or {}).get("data")


def announcement_statistic(c: Client, gid: str, stock_type: int = 1) -> Any:
    r = c.call("GET", CAPI, "/cloud-listed-company/listed/announcementStatistic", params={
        "gid": gid, "stockType": stock_type,
    })
    return (r.data or {}).get("data")


def prospectus(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-listed-company/listed/getProspectusList.json", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def corp_guarantees(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-listed-company/listed/getCorpGuarantees.json", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def corp_illegals(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-listed-company/listed/getCorpIllegals.json", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def financial_list_v2(
    c: Client, gid: str, time_type: str = "QUARTER", data_type: str = "FINANCIAL",
    company_type: str = "A", code_type: str = "HB", quarter_list: list[int] | None = None,
    amount_unit: int = 0, decimal: int = 2,
) -> Any:
    body = {
        "gid": gid, "timeType": time_type, "dataType": data_type,
        "companyType": company_type, "codeType": code_type,
        "hideLine": False, "showBasis": False,
        "amountUnit": amount_unit, "timeSort": 0, "decimal": decimal,
        "quarterList": quarter_list if quarter_list is not None else [5, 4],
    }
    r = c.call("POST", CAPI, "/cloud-newdim/listedCompany/financial/listV2", body=body)
    return (r.data or {}).get("data")


def financial_analysis(c: Client, gid: str, hk_report: bool = False) -> Any:
    r = c.call("GET", CAPI, "/cloud-company-background/company/financialAnalysis.json", params={
        "gid": gid, "hkReport": "true" if hk_report else "false",
    })
    return (r.data or {}).get("data")


def stock_pledge_trend(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-operating-risk/operating/stockPledge/trend.json", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def stock_pledge_ratio(c: Client, gid: str, page_num: int = 1, page_size: int = 10, date_str: str = "") -> Any:
    r = c.call("GET", CAPI, "/cloud-operating-risk/operating/stockPledge/ratio.json", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num, "dateStr": date_str,
    })
    return (r.data or {}).get("data")


def stock_pledge_shareholder(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-operating-risk/operating/stockPledge/shareholderList.json", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def stock_pledge_detail(c: Client, gid: str, page_num: int = 1, page_size: int = 10, status: str = "-100") -> Any:
    r = c.call("GET", CAPI, "/cloud-operating-risk/operating/stockPledge/detailList.json", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num, "status": status,
    })
    return (r.data or {}).get("data")


def stock_pledge_stock_detail(c: Client, gid: str, page_num: int = 1, page_size: int = 10, status: str = "-100") -> Any:
    r = c.call("GET", CAPI, "/cloud-operating-risk/operating/stockPledge/stockDetailList.json", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num, "status": status,
    })
    return (r.data or {}).get("data")
