"""Group (集团) endpoints."""
from __future__ import annotations

from typing import Any

from ..http import Client


CAPI = "capi.tianyancha.com"


def tag_list(c: Client, pid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-company-group/humanGroup/tagList/v2", params={"pid": pid})
    return (r.data or {}).get("data")


def group_list(
    c: Client, pid: str, hgid: str, cgid: str,
    page_num: int = 1, page_size: int = 10, gtype: str = "-100",
) -> Any:
    r = c.call("GET", CAPI, "/cloud-company-group/humanGroup/groupList", params={
        "pid": pid, "hgid": hgid, "cgid": cgid,
        "pageNum": page_num, "pageSize": page_size, "type": gtype,
    })
    return (r.data or {}).get("data")
