"""stderr-only logger — keeps stdout clean for JSON consumers."""
from __future__ import annotations

import os
import sys
import time


LEVELS = {"debug": 10, "info": 20, "warn": 30, "error": 40, "silent": 100}


def _level_from_env() -> int:
    raw = os.environ.get("TYC_LOG_LEVEL", "info").lower()
    return LEVELS.get(raw, 20)


class Logger:
    def __init__(self) -> None:
        self.level = _level_from_env()

    def set_level(self, level: str) -> None:
        self.level = LEVELS.get(level.lower(), self.level)

    def _log(self, lvl: int, tag: str, *parts) -> None:
        if lvl < self.level:
            return
        t = time.strftime("%H:%M:%S")
        msg = " ".join(str(p) for p in parts)
        sys.stderr.write(f"[{t}] {tag} {msg}\n")
        sys.stderr.flush()

    def debug(self, *parts) -> None:
        self._log(10, "DEBUG", *parts)

    def info(self, *parts) -> None:
        self._log(20, "INFO ", *parts)

    def warn(self, *parts) -> None:
        self._log(30, "WARN ", *parts)

    def error(self, *parts) -> None:
        self._log(40, "ERROR", *parts)


log = Logger()
