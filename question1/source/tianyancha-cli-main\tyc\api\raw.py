"""Raw passthrough — call any endpoint not yet specifically wrapped.

Useful when the user (or Agent) knows the URL but the CLI doesn't have a
dedicated command yet. Works for any of the tianyancha.com API hosts.
"""
from __future__ import annotations

import json
from typing import Any

from ..http import Client


def raw_get(c: Client, host: str, path: str, params: dict | None = None) -> Any:
    r = c.call("GET", host, path, params=params or {})
    return r.data if r.data is not None else r.text


def raw_post(c: Client, host: str, path: str, body: Any = None, params: dict | None = None) -> Any:
    r = c.call("POST", host, path, params=params or {}, body=body)
    return r.data if r.data is not None else r.text
