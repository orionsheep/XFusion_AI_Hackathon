"""User / auth / session endpoints."""
from __future__ import annotations

from ..http import Client


CAPI = "capi.tianyancha.com"
NAPI = "napi-huawei.tianyancha.com"


def user_info(c: Client) -> dict:
    r = c.call("GET", NAPI, "/next/web/getUserInfo")
    return r.data.get("data") if isinstance(r.data, dict) else r.data


def user_states(c: Client) -> dict:
    r = c.call("GET", NAPI, "/next/web/getUserStates")
    return r.data


def user_base(c: Client) -> dict:
    r = c.call("GET", CAPI, "/tyc-user/personal/center/base/query")
    return (r.data or {}).get("data")


def rights_type(c: Client) -> dict:
    r = c.call("GET", CAPI, "/tyc-user/personal/center/rightsType")
    return (r.data or {}).get("data")


def sys_config(c: Client) -> dict:
    r = c.call("GET", NAPI, "/services/v3/appuser/getSysConfig")
    return (r.data or {}).get("data", r.data)


def global_auth(c: Client) -> dict:
    r = c.call("GET", "cloud-gateway.tianyancha.com", "/service-auth/service/global/auth")
    return (r.data or {}).get("data", r.data)


def export_rights(c: Client) -> dict:
    r = c.call("GET", CAPI, "/tyc-export/export/user/rights", params={"spm": "i299"})
    return (r.data or {}).get("data")
