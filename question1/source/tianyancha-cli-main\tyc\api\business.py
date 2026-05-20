"""Business-state endpoints (经营状态: licenses/recruit/social/bids/certs/ranking/tax...)."""
from __future__ import annotations

from typing import Any

from ..http import Client


CAPI = "capi.tianyancha.com"


def license_list(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-business-state/license/licenseList", params={
        "gid": gid, "pageNum": page_num, "pageSize": page_size,
    })
    return (r.data or {}).get("data")


def license_history(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-business-state/license/historyLicenseList", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def recruitment_list(
    c: Client, gid: str, page_num: int = 1, page_size: int = 10,
    start_date: str = "", experience: str = "", city: str = "", full_search: str = "",
) -> Any:
    r = c.call("GET", CAPI, "/cloud-business-state/recruitment/list", params={
        "graphId": gid, "pageSize": page_size, "pageNum": page_num,
        "startDate": start_date, "experience": experience, "city": city, "fullSearchText": full_search,
    })
    return (r.data or {}).get("data")


def recruitment_statistics(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-business-state/recruitment/statistics", params={"graphId": gid})
    return (r.data or {}).get("data")


def weibo_list(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-business-state/weibo/list", params={
        "graphId": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def wechat_list(c: Client, gid: str, page_num: int = 1, page_size: int = 1) -> Any:
    r = c.call("GET", CAPI, "/cloud-business-state/wechat/list", params={
        "graphId": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def bid_list(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    body = {"gid": gid, "pageSize": page_size, "pageNum": page_num}
    r = c.call("POST", CAPI, "/cloud-business-state/bid/company/announce/list", body=body)
    return (r.data or {}).get("data")


def check_list(c: Client, name: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-business-state/check/list", params={
        "name": name, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def product_qc(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-business-state/check/productQualitySupervision/list", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def certification_qc(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-business-state/check/certificationSupervision/list", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def double_check(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-business-state/doublecheck/list/web", params={
        "graphId": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def tax_credit(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-business-state/v3/ar/taxcred", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def taxpayer(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-business-state/common/taxpayer/list", params={
        "graphId": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def certificate_menu(c: Client) -> Any:
    r = c.call("GET", CAPI, "/cloud-business-state/company/certificate/menu/list")
    return (r.data or {}).get("data")


def certificate_list(
    c: Client, gid: str, page_num: int = 1, page_size: int = 40,
    status: str = "-100", issue_year: str = "-100", search_key: str = "",
) -> Any:
    body = {
        "companyGid": gid, "pageSize": page_size, "pageNum": page_num,
        "status": status, "issueYear": issue_year, "searchKey": search_key,
    }
    r = c.call("POST", CAPI, "/cloud-business-state/company/certificate/list", body=body)
    return (r.data or {}).get("data")


def certificate_detail(
    c: Client, gid: str, certificate_name: str = "-100", status: str = "-100",
    issue_year: str = "-100", page_num: int = 1, page_size: int = 10,
    search_key: str = "", sort_type: str = "",
) -> Any:
    body = {
        "companyGid": gid, "pageSize": page_size, "pageNum": page_num,
        "certificateName": certificate_name, "status": status, "issueYear": issue_year,
        "searchKey": search_key, "sortType": sort_type,
    }
    r = c.call("POST", CAPI, "/cloud-business-state/company/certificate/detail/list", body=body)
    return (r.data or {}).get("data")


def certificate_chart(c: Client, gid: str) -> Any:
    body = {"companyGid": gid}
    r = c.call("POST", CAPI, "/cloud-business-state/company/certificate/chart/analysis", body=body)
    return (r.data or {}).get("data")


def land_publicity(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-business-state/company/getLandPublicitys", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def purchase_land(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-business-state/v3/e/comPurchaseLand/purchaseLandV2", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def import_export(c: Client, gid: str, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-business-state/import/export/credit/info", params={
        "graphId": gid, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def standard_list(
    c: Client, gid: str, page_num: int = 1, page_size: int = 10,
    sort_field: str = "", sort_type: str = "-100",
) -> Any:
    r = c.call("GET", CAPI, "/cloud-business-state/standard/list", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num,
        "sortField": sort_field, "sortType": sort_type,
    })
    return (r.data or {}).get("data")


def ranking_company(c: Client, gid: str, year: str = "", page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-business-state/rankingList/list", params={
        "gid": gid, "year": year, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def ranking_human(c: Client, hgid: str, cgid: str, page_num: int = 1, page_size: int = 5) -> Any:
    r = c.call("GET", CAPI, "/cloud-business-state/rankingList/human/list", params={
        "hgid": hgid, "cgid": cgid, "pageNum": page_num, "pageSize": page_size,
    })
    return (r.data or {}).get("data")


def announcement_report(c: Client, gid: str, ctype: int = 1, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-business-state/announcement/announcementReport", params={
        "graphId": gid, "type": ctype, "pageSize": page_size, "pageNum": page_num,
    })
    return (r.data or {}).get("data")


def supply_summary(c: Client, gid: str, page_num: int = 1, page_size: int = 10, year: str = "-100") -> Any:
    r = c.call("GET", CAPI, "/cloud-business-state/supply/summaryList", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num, "year": year,
    })
    return (r.data or {}).get("data")


def client_summary(c: Client, gid: str, page_num: int = 1, page_size: int = 10, year: str = "-100") -> Any:
    r = c.call("GET", CAPI, "/cloud-business-state/client/summaryList", params={
        "gid": gid, "pageSize": page_size, "pageNum": page_num, "year": year,
    })
    return (r.data or {}).get("data")


def debt_credit_overview(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-operating-risk/debtAndCredit/countOverview", params={"gid": gid})
    return (r.data or {}).get("data")


def certificate_detail_v3(c: Client, cert_id: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-operating-risk/services/v3/expanse/certificateDetail", params={"id": cert_id})
    return (r.data or {}).get("data")
