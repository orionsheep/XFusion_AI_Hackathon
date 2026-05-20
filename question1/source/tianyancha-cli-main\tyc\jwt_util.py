"""Lightweight JWT decoder (no signature verification — we only need the claims)."""
from __future__ import annotations

import base64
import json
import time
from typing import Optional


def _b64decode(seg: str) -> bytes:
    seg += "=" * (-len(seg) % 4)
    return base64.urlsafe_b64decode(seg.encode("ascii"))


def decode(token: str) -> dict:
    """Return the JWT payload (claims) without verifying the signature."""
    try:
        parts = token.split(".")
        if len(parts) != 3:
            return {}
        payload = json.loads(_b64decode(parts[1]))
        return payload
    except Exception:
        return {}


def is_expired(token: str, skew: int = 60) -> bool:
    """True if the JWT's `exp` is in the past (with `skew` second tolerance)."""
    payload = decode(token)
    exp = payload.get("exp")
    if exp is None:
        return False
    return time.time() > (exp - skew)


def summary(token: str) -> dict:
    payload = decode(token)
    now = int(time.time())
    exp = payload.get("exp")
    iat = payload.get("iat")
    sub = payload.get("sub")
    info: dict = {
        "subject": sub,
        "issued_at": iat,
        "expires_at": exp,
        "issued_at_iso": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(iat)) if iat else None,
        "expires_at_iso": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(exp)) if exp else None,
        "expired": is_expired(token, skew=0),
        "seconds_remaining": (exp - now) if exp else None,
        "days_remaining": round((exp - now) / 86400, 2) if exp else None,
    }
    return info


def mask(token: str, head: int = 12, tail: int = 6) -> str:
    if not token:
        return ""
    if len(token) <= head + tail:
        return token
    return f"{token[:head]}...{token[-tail:]}"
