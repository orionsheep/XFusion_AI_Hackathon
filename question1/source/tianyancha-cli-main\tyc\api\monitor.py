"""Monitoring / focus endpoints."""
from __future__ import annotations

from typing import Any

from ..http import Client


CAPI = "capi.tianyancha.com"


def focus_state(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-monitor-provider/focus/state/", params={"id": gid})
    return (r.data or {}).get("data", r.data)


def check_monitor(c: Client, gid: str, ctype: int = 1, extra_id: str = "") -> Any:
    r = c.call("GET", CAPI, "/cloud-monitor-provider/v4/monitor/checkMonitor.json", params={
        "type": ctype, "gid": gid, "extraId": extra_id,
    })
    return (r.data or {}).get("data", r.data)


def check_monitor_new(c: Client, gid: str, ctype: int = 1) -> Any:
    r = c.call("GET", CAPI, "/cloud-monitor-provider/v4/monitor/checkMonitorNew.json", params={
        "type": ctype, "gid": gid,
    })
    return (r.data or {}).get("data", r.data)


def visitors_chart(c: Client, gid: str) -> Any:
    r = c.call("GET", CAPI, "/cloud-monitor-provider/userCenter/getVisitorsChartWeek.json", params={
        "companyGid": gid,
    })
    return (r.data or {}).get("data")


def brief_dynamic(c: Client, gid: str, entity_type: int = 1) -> Any:
    body = {"gid": gid, "entityType": entity_type}
    r = c.call("POST", CAPI, "/tyc-enterprise-monitor/monitor/brief/dynamic/list", body=body)
    return (r.data or {}).get("data")


def dynamic_list(c: Client, page_num: int = 1, page_size: int = 10, is_read: bool = False) -> Any:
    body = {"pageNum": page_num, "pageSize": page_size, "isRead": is_read}
    r = c.call("POST", CAPI, "/tyc-enterprise-monitor/monitor/dynamicList", body=body)
    return (r.data or {}).get("data")


def exist_new(c: Client) -> Any:
    r = c.call("GET", CAPI, "/tyc-enterprise-monitor/monitor/exist/new")
    return (r.data or {}).get("data", r.data)


def home_pop(c: Client) -> Any:
    r = c.call("GET", CAPI, "/tyc-enterprise-monitor/monitor/report/homePop")
    return (r.data or {}).get("data", r.data)


def my_focus_list(c: Client, flag: int = 1, page_num: int = 1, page_size: int = 10) -> Any:
    r = c.call("GET", CAPI, "/cloud-other-information/companyinfo/myPage/focusList/v3", params={
        "flag": flag, "pageNum": page_num, "pageSize": page_size,
    })
    return (r.data or {}).get("data")
