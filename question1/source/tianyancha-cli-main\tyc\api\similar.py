"""Similar / peer / recommended company endpoints."""
from __future__ import annotations

from typing import Any

from ..http import Client


CAPI = "capi.tianyancha.com"


def same_phone(c: Client, gid: str, page_num: int = 1, page_size: int = 20) -> Any:
    body = {"pageNum": page_num, "pageSize": page_size, "gid": gid}
    r = c.call("POST", CAPI, "/cloud-other-information/search/web/samePhoneCompany", body=body)
    return (r.data or {}).get("data")


def similar_company(c: Client, gid: str, page_num: int = 1, page_size: int = 20) -> Any:
    body = {"graphId": gid, "pageNum": page_num, "pageSize": page_size}
    r = c.call("POST", CAPI, "/cloud-other-information/search/web/similarCompany", body=body)
    return (r.data or {}).get("data")


def same_industry(c: Client, gid: str, ctype: int = 2) -> Any:
    r = c.call("GET", CAPI, "/cloud-search-seo/company/home/same/industry", params={
        "gid": gid, "type": ctype,
    })
    return (r.data or {}).get("data")


def same_city(c: Client, gid: str, ctype: int = 2) -> Any:
    r = c.call("GET", CAPI, "/cloud-search-seo/company/home/same/city", params={
        "gid": gid, "type": ctype,
    })
    return (r.data or {}).get("data")


def related(c: Client, gid: str, ctype: int = 2) -> Any:
    r = c.call("GET", CAPI, "/cloud-search-seo/company/home/related", params={
        "gid": gid, "type": ctype,
    })
    return (r.data or {}).get("data")


def new_company(c: Client, gid: str, ctype: int = 2) -> Any:
    r = c.call("GET", CAPI, "/cloud-search-seo/company/home/new", params={
        "gid": gid, "type": ctype,
    })
    return (r.data or {}).get("data")


def hot(c: Client, gid: str, ctype: int = 2) -> Any:
    r = c.call("GET", CAPI, "/cloud-search-seo/company/home/hot/", params={
        "gid": gid, "type": ctype,
    })
    return (r.data or {}).get("data")


def seo_company_recommend(c: Client) -> Any:
    r = c.call("GET", "napi-huawei.tianyancha.com", "/next/web/seo/seoCompanyRecommend")
    return (r.data or {}).get("data", r.data)


def seo_config(c: Client, ctype: str = "companyPT") -> Any:
    r = c.call("GET", "napi-huawei.tianyancha.com", "/next/web/seo/seoConfig", params={"type": ctype})
    return (r.data or {}).get("data", r.data)
