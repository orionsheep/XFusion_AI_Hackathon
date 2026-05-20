"""Output formatters: Agent-facing JSON is the default; pretty / md / csv are opt-in."""
from __future__ import annotations

import csv
import io
import json
import sys
from typing import Any, Iterable, Optional

try:
    from rich.console import Console  # type: ignore
    from rich.table import Table  # type: ignore
    _HAS_RICH = True
except Exception:  # pragma: no cover
    _HAS_RICH = False

from .errors import TycError


DEFAULT_FORMAT = "json"


def emit_success(data: Any, *, fmt: str = DEFAULT_FORMAT, meta: Optional[dict] = None) -> None:
    if fmt == "json":
        _emit_json({"ok": True, "error": None, "data": data, "meta": meta or {}})
    elif fmt == "pretty":
        _emit_pretty(data, meta)
    elif fmt == "md":
        _emit_md(data, meta)
    elif fmt == "csv":
        _emit_csv(data)
    elif fmt == "tsv":
        _emit_csv(data, delim="\t")
    elif fmt == "yaml":
        _emit_yaml(data)
    elif fmt == "raw":
        sys.stdout.write(str(data) + "\n")
    else:
        _emit_json({"ok": True, "error": None, "data": data, "meta": meta or {}})


def emit_error(err: BaseException, *, meta: Optional[dict] = None) -> int:
    """Emit a structured error envelope to stdout and return the appropriate exit code."""
    if isinstance(err, TycError):
        payload = err.to_dict()
        exit_code = err.exit_code
    else:
        payload = {
            "code": "UNKNOWN",
            "message": f"{type(err).__name__}: {err}",
            "exit_code": 99,
            "retryable": False,
            "hint": "",
        }
        exit_code = 99
    envelope = {"ok": False, "error": payload, "data": None, "meta": meta or {}}
    _emit_json(envelope)
    # Special agent-facing / user-facing block for auth errors.
    if payload["code"] in ("AUTH_MISSING", "AUTH_EXPIRED"):
        _emit_auth_help(payload)
    else:
        # Regular errors: short human-friendly line to stderr
        sys.stderr.write(f"{payload['code']}: {payload['message']}\n")
        if payload.get("hint"):
            sys.stderr.write(f"hint: {payload['hint']}\n")
    return exit_code


# ANSI escape codes (no external dep). Stripped when stderr isn't a TTY.
_ANSI = {
    "red":    "\033[31m",
    "green":  "\033[32m",
    "yellow": "\033[33m",
    "blue":   "\033[34m",
    "magenta": "\033[35m",
    "cyan":   "\033[36m",
    "bold":   "\033[1m",
    "dim":    "\033[2m",
    "reset":  "\033[0m",
}


def _colorize(text: str, *styles: str) -> str:
    if not sys.stderr.isatty():
        return text
    prefix = "".join(_ANSI.get(s, "") for s in styles)
    return f"{prefix}{text}{_ANSI['reset']}"


def _tyc_invocation() -> str:
    """Guess how the user invoked the CLI so auth-set example is accurate.

    Uses env TYC_INVOKE_NAME if set (bin wrappers can set this), else 'tyc'.
    """
    import os
    return os.environ.get("TYC_INVOKE_NAME") or "tyc"


def _emit_auth_help(payload: dict) -> None:
    """Print a visually prominent, step-by-step guide to refreshing credentials."""
    is_expired = payload["code"] == "AUTH_EXPIRED"
    title = "🔒 登录态已失效 (AUTH_EXPIRED)" if is_expired else "🔒 未登记凭证 (AUTH_MISSING)"
    subtitle = (
        "服务器拒绝了当前 token(JWT 已过期或被撤销),需要更新凭证"
        if is_expired
        else "还没有设置 X-AUTH-TOKEN / X-TYCID,无法调用受保护接口"
    )

    cmd = _tyc_invocation()

    box_width = 72
    sep = "━" * box_width
    # Agent-parseable sentinel (MUST stay stable — Claude's skill looks for this).
    sentinel = "TYC_AUTH_REQUIRED"

    lines = [
        "",
        _colorize(sep, "red", "bold"),
        _colorize(f"  {title}", "red", "bold"),
        _colorize(f"  {subtitle}", "red"),
        _colorize(sep, "red", "bold"),
        "",
        _colorize("请按以下步骤更新凭证(约 30 秒):", "yellow", "bold"),
        "",
        _colorize("  1.", "cyan", "bold") + " 打开浏览器,访问并登录:",
        _colorize("     https://www.tianyancha.com", "blue"),
        "",
        _colorize("  2.", "cyan", "bold") + " 按 " + _colorize("F12", "bold") +
            " 打开开发者工具,切到 " + _colorize("Network", "bold") + " 标签页",
        "",
        _colorize("  3.", "cyan", "bold") + " 刷新页面(或点击页面任意链接),在 Network 里找一个",
        "     以 " + _colorize("capi.tianyancha.com", "magenta") + " 开头的请求",
        "     (例如 /tyc-user/personal/center/rightsType)",
        "",
        _colorize("  4.", "cyan", "bold") + " 点开该请求,切到 " + _colorize("Headers", "bold") +
            " 标签,在 " + _colorize("Request Headers", "bold") + " 里复制:",
        "     • " + _colorize("X-AUTH-TOKEN", "green", "bold") +
            "  (以 " + _colorize("eyJ", "dim") + " 开头的长字符串,约 180 字符)",
        "     • " + _colorize("X-TYCID", "green", "bold") +
            "       (32 位十六进制 UUID)",
        "",
        _colorize("  5.", "cyan", "bold") + " 在终端执行:",
        "",
        _colorize(f"     {cmd} auth set --token='<粘贴 X-AUTH-TOKEN>' --tycid='<粘贴 X-TYCID>'", "green"),
        "",
        _colorize("  6.", "cyan", "bold") + " 验证是否成功:",
        "",
        _colorize(f"     {cmd} auth check", "green") +
            "   " + _colorize("# 会显示手机号 / 过期时间 / 剩余天数", "dim"),
        _colorize(f"     {cmd} auth whoami", "green") +
            "  " + _colorize("# 访问一次真实接口,确认网络+凭证都 OK", "dim"),
        "",
        _colorize(sep, "red", "bold"),
        _colorize("💡 小贴士:", "yellow", "bold"),
        "  • JWT 通常有效期 30 天,过期后需重新登录一次",
        "  • 凭证只保存在本机 " + _colorize("~/.tyc/auth.json", "blue") + "(权限 600),不会上传",
        "  • 也可通过环境变量: " + _colorize("TYC_AUTH_TOKEN=xxx TYC_TYCID=yyy", "dim"),
        "  • " + _colorize("TYC_AUTH_TOKEN / TYC_TYCID 已设但仍失败?", "yellow") +
            " 说明 token 本身过期或被撤,按上面重新抓一次",
        _colorize(sep, "red", "bold"),
        "",
        # Stable agent sentinel + one-liner copy for LLM parsing
        f"{sentinel}: code={payload['code']} cmd=\"{cmd} auth set --token=<JWT> --tycid=<UUID>\"",
        f"hint: {payload.get('hint', '')}" if payload.get("hint") else "",
        "",
    ]
    sys.stderr.write("\n".join(x for x in lines if x is not None))
    sys.stderr.flush()


def _emit_json(obj: Any) -> None:
    sys.stdout.write(json.dumps(obj, ensure_ascii=False, indent=2, default=str))
    sys.stdout.write("\n")
    sys.stdout.flush()


def _emit_pretty(data: Any, meta: Optional[dict]) -> None:
    if not _HAS_RICH:
        # Fallback: nicer JSON
        _emit_json({"data": data, "meta": meta or {}})
        return
    console = Console()
    _render_pretty(console, data)
    if meta:
        console.print(f"[dim]meta: {meta}[/dim]")


def _render_pretty(console: "Console", data: Any) -> None:
    if data is None:
        console.print("[dim](empty)[/dim]")
        return
    if isinstance(data, list):
        if not data:
            console.print("[dim](empty list)[/dim]")
            return
        if all(isinstance(x, dict) for x in data):
            keys = _union_keys(data)
            table = Table(show_lines=False, header_style="bold cyan")
            for k in keys:
                table.add_column(k, overflow="fold")
            for row in data:
                table.add_row(*[_fmt_cell(row.get(k)) for k in keys])
            console.print(table)
        else:
            for x in data:
                console.print(x)
        return
    if isinstance(data, dict):
        table = Table(show_header=False, show_lines=False)
        table.add_column("key", style="bold")
        table.add_column("value", overflow="fold")
        for k, v in data.items():
            table.add_row(str(k), _fmt_cell(v))
        console.print(table)
        return
    console.print(data)


def _union_keys(rows: list) -> list:
    seen = []
    s = set()
    for row in rows:
        for k in row.keys():
            if k not in s:
                s.add(k)
                seen.append(k)
    return seen


def _fmt_cell(v: Any) -> str:
    if v is None:
        return ""
    if isinstance(v, (dict, list)):
        return json.dumps(v, ensure_ascii=False)
    return str(v)


def _emit_md(data: Any, meta: Optional[dict]) -> None:
    buf = io.StringIO()
    if isinstance(data, list) and data and all(isinstance(x, dict) for x in data):
        keys = _union_keys(data)
        buf.write("| " + " | ".join(keys) + " |\n")
        buf.write("| " + " | ".join(["---"] * len(keys)) + " |\n")
        for row in data:
            cells = [_fmt_cell(row.get(k)).replace("|", "\\|").replace("\n", " ") for k in keys]
            buf.write("| " + " | ".join(cells) + " |\n")
    elif isinstance(data, dict):
        buf.write("| key | value |\n| --- | --- |\n")
        for k, v in data.items():
            cell = _fmt_cell(v).replace("|", "\\|")
            buf.write(f"| {k} | {cell} |\n")
    else:
        buf.write(f"```\n{data}\n```\n")
    if meta:
        buf.write(f"\n> meta: {meta}\n")
    sys.stdout.write(buf.getvalue())


def _emit_csv(data: Any, delim: str = ",") -> None:
    if not isinstance(data, list):
        data = [data] if isinstance(data, dict) else []
    if not data:
        return
    keys = _union_keys([x for x in data if isinstance(x, dict)])
    w = csv.writer(sys.stdout, delimiter=delim, quoting=csv.QUOTE_MINIMAL)
    w.writerow(keys)
    for row in data:
        if not isinstance(row, dict):
            continue
        w.writerow([_fmt_cell(row.get(k)) for k in keys])


def _emit_yaml(data: Any) -> None:
    try:
        import yaml  # type: ignore

        sys.stdout.write(yaml.safe_dump(data, allow_unicode=True, sort_keys=False))
    except Exception:
        # Fallback to JSON with a hint.
        sys.stderr.write("yaml not installed, falling back to json\n")
        _emit_json(data)


def pick_fields(rows: Iterable[dict], fields: list[str]) -> list[dict]:
    """Utility for callers to reduce API results to a specific set of columns."""
    return [{f: r.get(f) for f in fields} for r in rows]


def flatten(d: Any, prefix: str = "", out: Optional[dict] = None) -> dict:
    out = out if out is not None else {}
    if isinstance(d, dict):
        for k, v in d.items():
            key = f"{prefix}.{k}" if prefix else str(k)
            flatten(v, key, out)
    elif isinstance(d, list):
        for i, v in enumerate(d):
            key = f"{prefix}[{i}]"
            flatten(v, key, out)
    else:
        out[prefix] = d
    return out
