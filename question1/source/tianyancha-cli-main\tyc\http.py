"""HTTP client with retry, rate-limiting, circuit breaker, and error classification.

Uses the stdlib `urllib.request` to avoid external deps for the network layer;
this makes the CLI runnable with just Python's stdlib when no extras are
installed. Rich output uses `rich` if available, but HTTP always works.
"""
from __future__ import annotations

import gzip
import io
import json as jsonlib
import os
import random
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request
import zlib
from dataclasses import dataclass, field
from typing import Any, Optional

from . import jwt_util
from .errors import (
    ApiError,
    AuthExpiredError,
    AuthMissingError,
    ForbiddenError,
    NetworkError,
    NotFoundError,
    ProtocolError,
    RateLimitedError,
    RiskControlError,
)
from .logger import log


DEFAULT_UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36"
)

DEFAULT_HEADERS = {
    "Accept": "application/json, text/plain, */*",
    "Accept-Encoding": "gzip, deflate",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    "Cache-Control": "no-cache",
    "Origin": "https://www.tianyancha.com",
    "Pragma": "no-cache",
    "Referer": "https://www.tianyancha.com/",
    "Sec-Fetch-Dest": "empty",
    "Sec-Fetch-Mode": "cors",
    "Sec-Fetch-Site": "same-site",
    "User-Agent": DEFAULT_UA,
    "sec-ch-ua": '"Google Chrome";v="147", "Not.A/Brand";v="8", "Chromium";v="147"',
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": '"macOS"',
    "version": "TYC-Web",
}


def _rate_per_sec() -> float:
    try:
        return float(os.environ.get("TYC_RATE", "5"))
    except ValueError:
        return 5.0


@dataclass
class RateLimiter:
    rps: float = 5.0
    _last: float = 0.0
    _min_gap: float = field(init=False)

    def __post_init__(self) -> None:
        self._min_gap = 1.0 / max(self.rps, 0.1)

    def wait(self) -> None:
        now = time.monotonic()
        gap = now - self._last
        if gap < self._min_gap:
            time.sleep(self._min_gap - gap)
        self._last = time.monotonic()


@dataclass
class CircuitBreaker:
    max_consecutive_auth_fail: int = 5
    fails: int = 0

    def on_auth_fail(self) -> None:
        self.fails += 1

    def on_success(self) -> None:
        self.fails = 0

    def tripped(self) -> bool:
        return self.fails >= self.max_consecutive_auth_fail


@dataclass
class Response:
    status: int
    url: str
    text: str
    data: Any
    elapsed_ms: int
    headers: dict


class Client:
    def __init__(
        self,
        token: str = "",
        tycid: str = "",
        rate: Optional[float] = None,
        timeout: float = 30.0,
        retries: int = 3,
    ) -> None:
        self.token = token
        self.tycid = tycid
        self.timeout = timeout
        self.retries = retries
        self.limiter = RateLimiter(rps=rate if rate is not None else _rate_per_sec())
        self.breaker = CircuitBreaker()
        self._ssl = ssl.create_default_context()

    # ---- public API ---------------------------------------------------

    def get(self, url: str, params: Optional[dict] = None, **kw) -> Response:
        return self._request("GET", url, params=params, **kw)

    def post(self, url: str, json: Any = None, params: Optional[dict] = None, **kw) -> Response:
        return self._request("POST", url, params=params, json=json, **kw)

    def call(
        self,
        method: str,
        host: str,
        path: str,
        params: Optional[dict] = None,
        body: Any = None,
        extra_headers: Optional[dict] = None,
    ) -> Response:
        """Convenience entrypoint used by the api/ layer."""
        url = f"https://{host}{path}"
        params = {**(params or {}), "_": str(int(time.time() * 1000))}
        if method.upper() == "GET":
            return self.get(url, params=params, headers=extra_headers)
        return self.post(url, json=body, params=params, headers=extra_headers)

    # ---- internals ----------------------------------------------------

    def _build_headers(self, extra: Optional[dict] = None) -> dict:
        h = dict(DEFAULT_HEADERS)
        if self.token:
            h["X-AUTH-TOKEN"] = self.token
        if self.tycid:
            h["X-TYCID"] = self.tycid
        if extra:
            h.update(extra)
        return h

    def _preflight_auth(self) -> None:
        if not self.token or not self.tycid:
            # Auth header missing at all — we still allow public endpoints to go
            # through by not raising here; server will decide.
            return
        if jwt_util.is_expired(self.token, skew=30):
            raise AuthExpiredError("JWT is expired by client clock")

    def _request(
        self,
        method: str,
        url: str,
        params: Optional[dict] = None,
        json: Any = None,
        headers: Optional[dict] = None,
    ) -> Response:
        if self.breaker.tripped():
            raise RiskControlError(
                "Circuit breaker tripped after too many auth failures",
                hint="Stop making calls and refresh token first",
            )
        self._preflight_auth()

        # Build URL with query params.
        full_url = url
        if params:
            qs = urllib.parse.urlencode(
                [(k, str(v)) for k, v in params.items() if v is not None]
            )
            sep = "&" if "?" in url else "?"
            full_url = f"{url}{sep}{qs}"

        body_bytes = None
        hdrs = self._build_headers(headers)
        if json is not None:
            body_bytes = jsonlib.dumps(json, ensure_ascii=False).encode("utf-8")
            hdrs["Content-Type"] = "application/json"
            hdrs["Content-Length"] = str(len(body_bytes))

        last_exc: Optional[Exception] = None
        for attempt in range(self.retries + 1):
            self.limiter.wait()
            t0 = time.monotonic()
            log.debug(f"HTTP {method} {full_url}  attempt={attempt + 1}")
            try:
                req = urllib.request.Request(full_url, data=body_bytes, method=method)
                for k, v in hdrs.items():
                    req.add_header(k, v)
                with urllib.request.urlopen(req, timeout=self.timeout, context=self._ssl) as r:
                    raw = r.read()
                    enc = r.headers.get("Content-Encoding", "")
                    text = _decode_body(raw, enc)
                    elapsed = int((time.monotonic() - t0) * 1000)
                    resp_headers = {k: v for k, v in r.headers.items()}
                    return self._handle_success(r.status, r.url, text, elapsed, resp_headers)
            except urllib.error.HTTPError as e:
                raw = e.read() if hasattr(e, "read") else b""
                enc = e.headers.get("Content-Encoding", "") if e.headers else ""
                text = _decode_body(raw, enc) if raw else ""
                elapsed = int((time.monotonic() - t0) * 1000)
                log.debug(f"  HTTPError status={e.code} body[:200]={text[:200]}")
                classified = self._classify_http_error(e.code, text)
                # 401/403 -> terminal; 429/5xx -> retry
                if e.code == 429:
                    self._backoff(attempt, retry_after=e.headers.get("Retry-After") if e.headers else None)
                    last_exc = classified
                    continue
                if 500 <= e.code < 600:
                    self._backoff(attempt)
                    last_exc = classified
                    continue
                if e.code == 401:
                    self.breaker.on_auth_fail()
                raise classified
            except (urllib.error.URLError, TimeoutError, ConnectionError, OSError) as e:
                log.debug(f"  network error: {e!r}")
                last_exc = NetworkError(f"{type(e).__name__}: {e}")
                self._backoff(attempt)
                continue
            except jsonlib.JSONDecodeError as e:
                log.debug(f"  JSON decode error: {e}")
                last_exc = ProtocolError(str(e))
                if attempt == 0:
                    self._backoff(attempt)
                    continue
                break

        raise last_exc if last_exc else NetworkError("Retries exhausted")

    def _backoff(self, attempt: int, retry_after: Optional[str] = None) -> None:
        if retry_after:
            try:
                t = float(retry_after)
                log.warn(f"  backoff {t:.1f}s (Retry-After)")
                time.sleep(t)
                return
            except ValueError:
                pass
        base = 0.5 * (2**attempt)
        jitter = random.uniform(0, 0.3)
        delay = min(8.0, base + jitter)
        log.warn(f"  backoff {delay:.2f}s (attempt {attempt + 1})")
        time.sleep(delay)

    def _classify_http_error(self, code: int, text: str) -> Exception:
        if code == 401:
            return AuthExpiredError(f"HTTP 401: {text[:200]}")
        if code == 403:
            return ForbiddenError(f"HTTP 403: {text[:200]}")
        if code == 404:
            return NotFoundError(f"HTTP 404: {text[:200]}")
        if code == 429:
            return RateLimitedError(f"HTTP 429: {text[:200]}")
        if 500 <= code < 600:
            return NetworkError(f"HTTP {code}: {text[:200]}")
        return ApiError(f"HTTP {code}: {text[:200]}")

    def _handle_success(
        self, status: int, url: str, text: str, elapsed: int, headers: dict
    ) -> Response:
        data: Any = None
        if text:
            try:
                data = jsonlib.loads(text)
            except jsonlib.JSONDecodeError:
                # not json — return raw text
                data = None

        # TYC envelope: detect logical errors even on HTTP 200.
        if isinstance(data, dict):
            state = data.get("state")
            is_login = data.get("isLogin")
            error_code = data.get("errorCode")
            message = data.get("message") or ""
            special = data.get("special") or ""

            # Known authoritative error shapes:
            #   - state == "error"
            #   - errorCode in auth/terminal set
            # Other non-zero codes (e.g. 600001 for "search needs captcha") are
            # surfaced as data but not raised — caller inspects the envelope.
            auth_fail_codes = {-500, -401, 401, 40101, 401001, 302004, 302005}
            is_error_state = state == "error"
            auth_msg_markers = ("请登录", "登录", "login", "令牌", "token")
            msg_lower = (message + special).lower()
            is_auth_fail = (
                error_code in auth_fail_codes
                or any(m in message or m in special for m in auth_msg_markers if isinstance(m, str) and not m.isascii())
                or ("login" in msg_lower and error_code and error_code != 0)
            )

            if is_error_state or is_auth_fail:
                # Classify by message content / code.
                combined = f"{message} {special}".lower()
                if (
                    is_login == 0
                    and ("登录" in message or "登录" in special or "login" in combined or error_code in (-500, -401, 401, 40101))
                ):
                    self.breaker.on_auth_fail()
                    raise AuthExpiredError(
                        f"Server rejected auth: errorCode={error_code} message='{message}'"
                    )
                if "风控" in message or "风控" in special or "risk" in combined:
                    raise RiskControlError(f"Risk control: {message or special}")
                if "vip" in combined or "会员" in message or "权限" in message:
                    raise ForbiddenError(f"Permission: {message or special}")
                if "不存在" in message or "not found" in combined:
                    raise NotFoundError(f"Not found: {message or special}")
                raise ApiError(
                    f"API error: state={state} errorCode={error_code} message='{message}'",
                    extra={"state": state, "errorCode": error_code, "message": message},
                )

        self.breaker.on_success()
        return Response(status=status, url=url, text=text, data=data, elapsed_ms=elapsed, headers=headers)


def _decode_body(raw: bytes, encoding: str) -> str:
    if not raw:
        return ""
    enc = (encoding or "").lower()
    try:
        if enc == "gzip":
            raw = gzip.decompress(raw)
        elif enc == "deflate":
            try:
                raw = zlib.decompress(raw)
            except zlib.error:
                raw = zlib.decompress(raw, -zlib.MAX_WBITS)
        elif enc == "br":
            try:
                import brotli  # type: ignore
                raw = brotli.decompress(raw)
            except Exception:
                pass
        elif enc == "zstd":
            try:
                import zstandard  # type: ignore
                raw = zstandard.ZstdDecompressor().decompress(raw)
            except Exception:
                pass
    except Exception as e:
        log.warn(f"decode body failed ({enc}): {e}")
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return raw.decode("utf-8", errors="replace")


def client_from_auth(auth) -> Client:
    """Build a Client from an Auth object (raises if missing when required)."""
    return Client(token=auth.token, tycid=auth.tycid)


def require_auth(auth) -> None:
    if not auth.is_set():
        raise AuthMissingError(
            "未登记凭证 (X-AUTH-TOKEN / X-TYCID)",
        )
