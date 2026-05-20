"""Credential + runtime config management."""
from __future__ import annotations

import json
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Optional


CONFIG_DIR = Path(os.environ.get("TYC_CONFIG_DIR", Path.home() / ".tyc"))
AUTH_FILE = CONFIG_DIR / "auth.json"


@dataclass
class Auth:
    token: str = ""
    tycid: str = ""
    source: str = "none"  # cli | env | file | none

    def is_set(self) -> bool:
        return bool(self.token) and bool(self.tycid)


def load_auth(cli_token: Optional[str] = None, cli_tycid: Optional[str] = None) -> Auth:
    # Priority: CLI > env > file
    if cli_token or cli_tycid:
        return Auth(
            token=cli_token or os.environ.get("TYC_AUTH_TOKEN", ""),
            tycid=cli_tycid or os.environ.get("TYC_TYCID", ""),
            source="cli",
        )
    env_token = os.environ.get("TYC_AUTH_TOKEN", "")
    env_tycid = os.environ.get("TYC_TYCID", "")
    if env_token and env_tycid:
        return Auth(token=env_token, tycid=env_tycid, source="env")
    if AUTH_FILE.exists():
        try:
            with AUTH_FILE.open("r") as f:
                d = json.load(f)
            tok = d.get("token", "")
            tid = d.get("tycid", "")
            if tok and tid:
                return Auth(token=tok, tycid=tid, source="file")
        except Exception:
            pass
    return Auth(source="none")


def save_auth(token: str, tycid: str) -> None:
    CONFIG_DIR.mkdir(parents=True, exist_ok=True)
    with AUTH_FILE.open("w") as f:
        json.dump({"token": token, "tycid": tycid}, f, ensure_ascii=False, indent=2)
    try:
        AUTH_FILE.chmod(0o600)
    except Exception:
        pass


def clear_auth() -> bool:
    if AUTH_FILE.exists():
        AUTH_FILE.unlink()
        return True
    return False
