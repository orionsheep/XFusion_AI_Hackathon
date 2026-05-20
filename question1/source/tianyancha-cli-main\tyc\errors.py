"""Typed exception classes and exit codes used across the CLI."""
from __future__ import annotations


# Exit code contract (documented for Agent consumers).
EXIT_OK = 0
EXIT_USAGE = 1
EXIT_AUTH_MISSING = 2
EXIT_AUTH_EXPIRED = 3
EXIT_API_ERROR = 4
EXIT_NETWORK_ERROR = 5
EXIT_RATE_LIMITED = 6
EXIT_RISK_CONTROL = 7
EXIT_NOT_FOUND = 8
EXIT_UNKNOWN = 99


class TycError(Exception):
    """Base exception for the CLI. Carries a structured error payload
    suitable for being embedded in Agent-facing JSON output."""

    code: str = "UNKNOWN"
    exit_code: int = EXIT_UNKNOWN
    retryable: bool = False
    hint: str = ""

    def __init__(
        self,
        message: str = "",
        *,
        code: str | None = None,
        exit_code: int | None = None,
        retryable: bool | None = None,
        hint: str | None = None,
        extra: dict | None = None,
    ) -> None:
        super().__init__(message)
        if code is not None:
            self.code = code
        if exit_code is not None:
            self.exit_code = exit_code
        if retryable is not None:
            self.retryable = retryable
        if hint is not None:
            self.hint = hint
        self.extra = extra or {}

    def to_dict(self) -> dict:
        return {
            "code": self.code,
            "message": str(self),
            "exit_code": self.exit_code,
            "retryable": self.retryable,
            "hint": self.hint,
            **({"extra": self.extra} if self.extra else {}),
        }


class UsageError(TycError):
    code = "USAGE_ERROR"
    exit_code = EXIT_USAGE
    retryable = False


class AuthMissingError(TycError):
    code = "AUTH_MISSING"
    exit_code = EXIT_AUTH_MISSING
    retryable = False
    hint = (
        "请用 `tyc auth set --token=<JWT> --tycid=<UUID>` 登记凭证。"
        "获取方法: 浏览器登录 tianyancha.com → F12 Network → 任一 api.* 请求 → "
        "复制 X-AUTH-TOKEN 和 X-TYCID 的值"
    )


class AuthExpiredError(TycError):
    code = "AUTH_EXPIRED"
    exit_code = EXIT_AUTH_EXPIRED
    retryable = False
    hint = (
        "JWT 已过期或被服务器拒绝。请重新登录 tianyancha.com 并用 "
        "`tyc auth set --token=<新 JWT> --tycid=<UUID>` 更新凭证"
    )


class ForbiddenError(TycError):
    code = "FORBIDDEN"
    exit_code = EXIT_API_ERROR
    retryable = False
    hint = "可能需要 VIP 权限或该接口对当前账号不开放"


class NotFoundError(TycError):
    code = "NOT_FOUND"
    exit_code = EXIT_NOT_FOUND
    retryable = False


class ApiError(TycError):
    code = "API_ERROR"
    exit_code = EXIT_API_ERROR
    retryable = False


class RiskControlError(TycError):
    code = "RISK_CONTROL"
    exit_code = EXIT_RISK_CONTROL
    retryable = False
    hint = (
        "触发反爬风控。建议: 降低并发 (--concurrency 1)、增加延迟 "
        "(export TYC_RATE=1)、更换出口 IP、或稍后重试"
    )


class RateLimitedError(TycError):
    code = "RATE_LIMITED"
    exit_code = EXIT_RATE_LIMITED
    retryable = True
    hint = "HTTP 429 — 已被限流。可稍后重试或降低并发"


class NetworkError(TycError):
    code = "NETWORK_ERROR"
    exit_code = EXIT_NETWORK_ERROR
    retryable = True


class ProtocolError(TycError):
    code = "PROTOCOL_ERROR"
    exit_code = EXIT_NETWORK_ERROR
    retryable = True
    hint = "服务器返回非法响应(非 JSON / 被截断)。已重试仍失败"
