"""Main CLI dispatcher: argparse + subcommand router.

Usage:
    python -m tyc <command> [args...]
    ./tyc <command> [args...]

Global flags:
    --token=<JWT>       X-AUTH-TOKEN (overrides env and file)
    --tycid=<UUID>      X-TYCID
    --fmt=<mode>        json (default) | pretty | md | csv | tsv | yaml | raw
    --chart=<mode>      ascii | png | html — enables charts for supported commands
    --png=<file>        PNG output path (for --chart png)
    --page-num=N        pagination
    --page-size=N       pagination
    --verbose / --debug
"""
from __future__ import annotations

import argparse
import json as jsonlib
import sys
from pathlib import Path
from typing import Any, Callable

from . import __version__
from . import config, http, jwt_util, output
from .errors import (
    EXIT_OK,
    EXIT_USAGE,
    AuthMissingError,
    TycError,
    UsageError,
)
from .http import Client
from .logger import log


# Registry maps "command-path" -> handler function.
# Handler signature: (args: Namespace, client: Client | None) -> Any (data payload)
_HANDLERS: dict[str, Callable[..., Any]] = {}


def register(name: str):
    def deco(fn):
        _HANDLERS[name] = fn
        return fn
    return deco


# ---- auth / util commands (no client needed) ----------------------------

@register("auth.set")
def _cmd_auth_set(args, _):
    if not args.token or not args.tycid:
        raise UsageError("需要 --token=<JWT> 和 --tycid=<UUID>")
    config.save_auth(args.token, args.tycid)
    info = jwt_util.summary(args.token)
    return {"saved_to": str(config.AUTH_FILE), "token_info": info, "tycid": args.tycid}


@register("auth.check")
def _cmd_auth_check(args, _):
    auth = config.load_auth(args.token, args.tycid)
    if not auth.is_set():
        raise AuthMissingError("凭证未配置")
    info = jwt_util.summary(auth.token)
    status = "ok"
    warning = None
    if info.get("expired"):
        status = "expired"
        warning = "JWT 已过期,请立刻更新凭证 (见 tyc auth set)"
    elif isinstance(info.get("days_remaining"), (int, float)) and info["days_remaining"] < 3:
        status = "expiring_soon"
        warning = f"JWT 仅剩 {info['days_remaining']:.1f} 天就过期,建议尽快更新"

    # Probe VIP status via getUserInfo (best-effort — no-op on network error / expired token).
    vip = {
        "probed": False,
        "is_vip": None,
        "is_svip": None,
        "is_enterprise_vip": None,
        "vip_to_time": None,
        "vip_to_time_iso": None,
        "vip_days_remaining": None,
        "tier": None,
        "warning": None,
    }
    if not info.get("expired") and not getattr(args, "no_vip_probe", False):
        try:
            from .http import Client as _Client
            from .api import auth as _api_auth
            _c = _Client(token=auth.token, tycid=auth.tycid, rate=1, timeout=10, retries=0)
            uinfo = _api_auth.user_info(_c) or {}
            uinfo_info = uinfo.get("info") if isinstance(uinfo, dict) and "info" in uinfo else uinfo
            if not isinstance(uinfo_info, dict):
                uinfo_info = {}

            def _truthy(v):
                if isinstance(v, bool): return v
                if isinstance(v, (int, float)): return v != 0
                if isinstance(v, str): return v.lower() in ("true", "1", "yes")
                return False

            is_vip   = _truthy(uinfo_info.get("isVip"))
            is_svip  = _truthy(uinfo_info.get("isSvip"))
            is_ent   = _truthy(uinfo_info.get("isValidEnterpriseVip"))
            is_month = _truthy(uinfo_info.get("vipToMonth"))
            vip_to_ms_raw = uinfo_info.get("vipToTime") or uinfo_info.get("yellowDiamondEndTime") or 0
            try:
                vip_to_ms = int(vip_to_ms_raw)
            except Exception:
                vip_to_ms = 0

            from datetime import datetime, timezone
            vip_days = None
            vip_iso = None
            if vip_to_ms and vip_to_ms > 10**10:
                dt = datetime.fromtimestamp(vip_to_ms / 1000, tz=timezone.utc).astimezone()
                vip_iso = dt.strftime("%Y-%m-%d %H:%M:%S")
                vip_days = round((dt.timestamp() - datetime.now().timestamp()) / 86400, 2)

            # Pick the strongest tier label
            if is_ent:       tier = "enterprise_vip"
            elif is_svip:    tier = "svip"
            elif is_vip:     tier = "vip" + ("_monthly" if is_month else "")
            else:            tier = "none"

            vip_warning = None
            if tier == "none":
                vip_warning = "账号非 VIP,司法分布/最终受益人/同电话等多个接口会返回空或支付页"
            elif vip_days is not None and vip_days < 3:
                vip_warning = f"VIP 仅剩 {vip_days:.1f} 天,可能很快失效"
            elif vip_days is not None and vip_days < 0:
                vip_warning = "VIP 已过期(vipToTime 在当前时间之前)"

            vip = {
                "probed": True,
                "is_vip": is_vip,
                "is_svip": is_svip,
                "is_enterprise_vip": is_ent,
                "vip_to_time": vip_to_ms or None,
                "vip_to_time_iso": vip_iso,
                "vip_days_remaining": vip_days,
                "tier": tier,
                "warning": vip_warning,
            }
            # Bubble VIP downgrade to stderr so agents / humans notice
            if vip_warning:
                sys.stderr.write(f"ℹ️  VIP: {vip_warning}\n")
            else:
                label = {"enterprise_vip": "企业 VIP", "svip": "SVIP", "vip": "标准 VIP",
                         "vip_monthly": "月度 VIP", "none": "非 VIP"}.get(tier, tier)
                suffix = f"(到 {vip_iso})" if vip_iso else ""
                sys.stderr.write(f"✓  VIP 状态: {label} {suffix}\n")
        except Exception as _e:  # noqa: BLE001 — best-effort probe
            log.debug(f"vip probe failed: {_e!r}")
            vip["warning"] = f"无法在线验证 VIP: {type(_e).__name__}"

    # Emit a stderr warning so scripts can pick it up visually too
    if warning:
        sys.stderr.write(f"⚠️  {warning}\n")
    return {
        "source": auth.source,
        "token_masked": jwt_util.mask(auth.token),
        "tycid": auth.tycid,
        "token_info": info,
        "vip": vip,
        "status": status,
        "warning": warning,
    }


@register("auth.clear")
def _cmd_auth_clear(args, _):
    ok = config.clear_auth()
    return {"cleared": ok, "path": str(config.AUTH_FILE)}


@register("auth.whoami")
def _cmd_whoami(args, client):
    from .api import auth as api_auth
    info = api_auth.user_info(client)
    states = api_auth.user_states(client)
    return {"info": info, "states": states}


@register("auth.rights")
def _cmd_rights(args, client):
    from .api import auth as api_auth
    return {
        "rights_type": api_auth.rights_type(client),
        "export_rights": api_auth.export_rights(client),
        "global_auth": api_auth.global_auth(client),
    }


@register("auth.sys-config")
def _cmd_sys_config(args, client):
    from .api import auth as api_auth
    return api_auth.sys_config(client)


@register("endpoints")
def _cmd_endpoints(args, _):
    """Print the bundled endpoint DB so Agent can discover every known endpoint."""
    p = Path(__file__).parent / "data" / "endpoints.json"
    if not p.exists():
        raise UsageError(f"endpoints.json not found at {p}")
    with p.open("r") as f:
        data = jsonlib.load(f)
    if args.category:
        data = [e for e in data if e.get("category") == args.category]
    if args.search:
        s = args.search.lower()
        data = [e for e in data if s in e["path"].lower() or s in (e.get("description") or "").lower()]
    return data


@register("docs")
def _cmd_docs(args, _):
    """Print full schema for one or more endpoints (for agent discovery)."""
    p = Path(__file__).parent / "data" / "endpoints.json"
    with p.open("r") as f:
        data = jsonlib.load(f)
    matches = []
    q = (args.query or "").lower()
    for e in data:
        hits = [
            e["id"].lower() == q,
            e["path"].lower() == q,
            q and q in e["path"].lower(),
            q and q in e.get("description", "").lower(),
            q and q in e["id"].lower(),
        ]
        if any(hits):
            matches.append(e)
    if not matches:
        raise UsageError(f"no endpoint matches '{args.query}'. Try `tyc endpoints --search <kw>`")
    # If only one match, return its full schema; else return summaries.
    if len(matches) == 1:
        m = matches[0]
        return {
            "id": m["id"],
            "method": m["method"],
            "host": m["host"],
            "path": m["path"],
            "category": m["category"],
            "description": m.get("description", ""),
            "params_query": m.get("params_query", {}),
            "params_body": m.get("params_body", {}),
            "post_examples": m.get("post_examples", []),
            "response_sample": (m.get("response_sample") or "")[:600],
            "call_count_in_har": m.get("call_count"),
            "how_to_call": _how_to_call(m),
        }
    return [
        {"id": m["id"], "method": m["method"], "path": m["path"], "description": m.get("description", "")}
        for m in matches[:50]
    ]


def _how_to_call(e: dict) -> list[str]:
    """Suggest CLI invocations for a given endpoint."""
    suggestions = []
    path = e["path"]
    # Detect if we have a wrapper
    wrappers = {
        "/cloud-judicial-risk/judicialCase/list/v2": "tyc judicial case <gid>",
        "/cloud-intellectual-property/patent/patentListV7": "tyc ip patent <gid>",
        "/cloud-intellectual-property/intellectualProperty/trademarkList": "tyc ip trademark <gid>",
        "/cloud-company-background/company/annual/report/all": "tyc annual all <gid>",
        "/services/v3/t/details/appComIcV4/{gid}": "tyc company detail <gid>",
    }
    for p, cmd in wrappers.items():
        if p == path or p.replace("{gid}", "") in path:
            suggestions.append(cmd)
    # Always include raw fallback
    method = e["method"].lower()
    query = "?" + "&".join(f"{k}=..." for k in e.get("params_query", {}) if k != "_")[:80]
    if method == "get":
        suggestions.append(f"tyc raw get {e['host']} {e['path']} " + " ".join(f"-q {k}=..." for k in e.get('params_query', {}) if k != '_'))
    else:
        body_keys = list(e.get("params_body", {}).keys())
        if body_keys:
            body_example = {k: "..." for k in body_keys[:5]}
            suggestions.append(
                f"tyc raw post {e['host']} {e['path']} -d '{jsonlib.dumps(body_example, ensure_ascii=False)}'"
            )
        else:
            suggestions.append(f"tyc raw post {e['host']} {e['path']}")
    return suggestions


@register("version")
def _cmd_version(args, _):
    return {"version": __version__}


@register("completion")
def _cmd_completion(args, _):
    p = Path(__file__).resolve().parent.parent / "completions" / f"tyc.{args.shell}"
    if not p.exists():
        raise UsageError(f"completion script missing: {p}")
    # Print to stdout as raw text (not JSON-wrapped) for direct `source <()` use.
    sys.stdout.write(p.read_text())
    # Returning a sentinel tells main() to skip the JSON envelope.
    return _RAW_WRITTEN


_RAW_WRITTEN = object()


# ---- search ------------------------------------------------------------

@register("search.suggest")
def _cmd_suggest(args, client):
    from .api import search
    return search.suggest(client, args.keyword)


@register("search.company")
def _cmd_search_company(args, client):
    """Use suggest first; fall back to HTML search page."""
    from .api import search
    try:
        res = search.suggest(client, args.keyword)
        if res:
            return res
    except Exception as e:
        log.debug(f"suggest failed: {e}")
    return {"html": search.company_search_html(client, args.keyword, args.page_num or 1)[:2000]}


@register("search.filters")
def _cmd_filters(args, client):
    from .api import search
    return search.search_filters(client)


# ---- company -----------------------------------------------------------

@register("company.detail")
def _cmd_detail(args, client):
    from .api import company
    return company.detail(client, args.gid)


@register("company.base")
def _cmd_base(args, client):
    from .api import company
    return company.base_info_v5(client, args.gid)


@register("company.info")
def _cmd_company_info(args, client):
    from .api import company
    return company.info(client, args.gid)


@register("company.snapshot")
def _cmd_snapshot(args, client):
    from .api import search
    return search.company_snapshot(client, args.gid)


@register("company.realtime")
def _cmd_realtime(args, client):
    from .api import company
    return company.realtime(client, args.gid)


@register("company.peer")
def _cmd_peer(args, client):
    from .api import company
    return company.peer_analysis(client, args.gid)


@register("company.atlas")
def _cmd_atlas(args, client):
    from .api import company
    return company.atlas(client, args.gid)


@register("company.suspected")
def _cmd_suspected(args, client):
    from .api import company
    return company.suspected_related(client, args.gid, args.page_num, args.page_size)


@register("company.phones")
def _cmd_phones(args, client):
    from .api import company
    return company.phone_list(client, args.gid)


@register("company.pv")
def _cmd_pv(args, client):
    from .api import company
    return company.pv(client, args.gid)


@register("company.banner")
def _cmd_banner(args, client):
    from .api import company
    return company.banner(client)


# ---- equity ------------------------------------------------------------

@register("equity.shareholders")
def _cmd_shareholders(args, client):
    from .api import equity
    return equity.shareholders(client, args.gid, args.page_num, args.page_size)


@register("equity.branches")
def _cmd_branches(args, client):
    from .api import equity
    return equity.branches(client, args.gid, args.page_num, args.page_size)


@register("equity.invest")
def _cmd_invest(args, client):
    from .api import equity
    return equity.invest_list(client, args.gid, args.page_num, args.page_size)


@register("equity.control")
def _cmd_control(args, client):
    from .api import equity
    return equity.control_companies(client, args.gid, args.page_num, args.page_size)


@register("equity.actual")
def _cmd_actual(args, client):
    from .api import equity
    return equity.actual_controller(client, args.gid)


@register("equity.beneficiary")
def _cmd_beneficiary(args, client):
    from .api import equity
    return equity.beneficiary(client, args.gid, args.page_num, args.page_size)


@register("equity.change")
def _cmd_change(args, client):
    from .api import equity
    return equity.change_record(client, args.gid, args.page_num, args.page_size)


@register("equity.contribution")
def _cmd_contribution(args, client):
    from .api import equity
    return equity.shareholder_contribution(client, args.gid, args.page_num, args.page_size)


@register("equity.stock-change")
def _cmd_stock_change(args, client):
    from .api import equity
    return equity.stock_change(client, args.gid, args.page_num, args.page_size)


@register("equity.reg-capital")
def _cmd_reg_capital(args, client):
    from .api import equity
    return equity.reg_capital_graph(client, args.gid)


# ---- annual ------------------------------------------------------------

@register("annual.all")
def _cmd_annual_all(args, client):
    from .api import annual
    return annual.all_reports(client, args.gid)


@register("annual.detail")
def _cmd_annual_detail(args, client):
    from .api import annual
    return annual.report_detail(client, args.gid, args.report_id, args.page_num, args.page_size)


@register("annual.list")
def _cmd_annual_list(args, client):
    from .api import annual
    return annual.report_list(client, args.gid, args.page_num, args.page_size)


# ---- judicial ----------------------------------------------------------

@register("judicial.case")
def _cmd_case(args, client):
    from .api import judicial
    return judicial.case_list(client, args.gid, args.page_num, args.page_size)


@register("judicial.analysis")
def _cmd_case_analysis(args, client):
    from .api import judicial
    return judicial.case_analysis(client, args.gid)


@register("judicial.case-num")
def _cmd_case_num(args, client):
    from .api import judicial
    return judicial.case_num_distribute(client, args.gid)


@register("judicial.case-amount")
def _cmd_case_amount(args, client):
    from .api import judicial
    return judicial.case_amount_distribute(client, args.gid)


@register("judicial.case-trends")
def _cmd_case_trends(args, client):
    from .api import judicial
    return judicial.case_trends_distribute(client, args.gid)


@register("judicial.case-identity")
def _cmd_case_identity(args, client):
    from .api import judicial
    return judicial.case_identity_distribute(client, args.gid)


@register("judicial.case-type")
def _cmd_case_type(args, client):
    from .api import judicial
    return judicial.case_type_distribute(client, args.gid)


@register("judicial.case-reason")
def _cmd_case_reason(args, client):
    from .api import judicial
    return judicial.case_reason_distribute(client, args.gid)


@register("judicial.case-location")
def _cmd_case_location(args, client):
    from .api import judicial
    return judicial.case_location_distribute(client, args.gid)


@register("judicial.court-notice")
def _cmd_court_notice(args, client):
    from .api import judicial
    return judicial.court_notice(client, args.gid, args.page_num, args.page_size)


@register("judicial.court-register")
def _cmd_court_register(args, client):
    from .api import judicial
    return judicial.court_register(client, args.gid, args.page_num, args.page_size)


@register("judicial.court-announcement")
def _cmd_court_ann(args, client):
    from .api import judicial
    return judicial.court_announcement(client, args.gid, args.page_num, args.page_size)


@register("judicial.lawsuit")
def _cmd_lawsuit(args, client):
    from .api import judicial
    return judicial.lawsuit_v1(client, args.gid, args.page_num, args.page_size)


@register("judicial.lawsuit-stat")
def _cmd_lawsuit_stat(args, client):
    from .api import judicial
    return judicial.lawsuit_statistic(client, args.gid)


@register("judicial.litigation")
def _cmd_litigation(args, client):
    from .api import judicial
    return judicial.litigation_related_list(client, args.gid, args.page_num, args.page_size)


# ---- history -----------------------------------------------------------

@register("history.commerce")
def _cmd_hist_commerce(args, client):
    from .api import history
    return history.commerce_info(client, args.gid)


@register("history.officer")
def _cmd_hist_officer(args, client):
    from .api import history
    return history.officer(client, args.gid, args.page_num, args.page_size)


@register("history.staff")
def _cmd_hist_staff(args, client):
    from .api import history
    return history.staff(client, args.gid)


@register("history.holders")
def _cmd_hist_holders(args, client):
    from .api import history
    return history.shareholder_mirror(client, args.gid)


@register("history.foreign-invest")
def _cmd_hist_foreign(args, client):
    from .api import history
    return history.foreign_investment(client, args.gid, args.page_num, args.page_size)


@register("history.lawsuit")
def _cmd_hist_lawsuit(args, client):
    from .api import history
    return history.lawsuit_with_label(client, args.gid, args.page_num, args.page_size)


@register("history.court-register")
def _cmd_hist_court_reg(args, client):
    from .api import history
    return history.court_registers(client, args.gid, args.page_num, args.page_size)


@register("history.hearing")
def _cmd_hist_hearing(args, client):
    from .api import history
    return history.hearing_announcement(client, args.gid, args.page_num, args.page_size)


@register("history.executed")
def _cmd_hist_executed(args, client):
    from .api import history
    return history.executed_person(client, args.gid, args.page_num, args.page_size)


@register("history.human-legal")
def _cmd_hist_human_legal(args, client):
    from .api import history
    return history.human_legal_person(client, args.hgid, args.cgid, args.page_num, args.page_size)


@register("history.human-holder")
def _cmd_hist_human_holder(args, client):
    from .api import history
    return history.human_holder(client, args.hgid, args.cgid, args.page_num, args.page_size)


@register("history.human-officer")
def _cmd_hist_human_officer(args, client):
    from .api import history
    return history.human_officer(client, args.hgid, args.cgid, args.page_num, args.page_size)


@register("history.human-positions")
def _cmd_hist_human_positions(args, client):
    from .api import history
    return history.human_all_positions(client, args.hgid, args.cgid, args.page_num, args.page_size)


# ---- ip ----------------------------------------------------------------

@register("ip.patent")
def _cmd_patent(args, client):
    from .api import ip
    return ip.patent_list(client, args.gid, args.page_num, args.page_size)


@register("ip.patent-stat")
def _cmd_patent_stat(args, client):
    from .api import ip
    return ip.patent_stat(client, args.gid)


@register("ip.trademark")
def _cmd_trademark(args, client):
    from .api import ip
    return ip.trademark_list(client, args.gid, args.page_num, args.page_size)


@register("ip.trademark-stat")
def _cmd_trademark_stat(args, client):
    from .api import ip
    return ip.trademark_stat(client, args.gid)


@register("ip.trademark-doc")
def _cmd_trademark_doc(args, client):
    from .api import ip
    return ip.trademark_doc_list(client, args.gid, args.page_num, args.page_size)


@register("ip.software")
def _cmd_software(args, client):
    from .api import ip
    return ip.software_copyright(client, args.gid, args.page_num, args.page_size)


@register("ip.copyright")
def _cmd_copyright(args, client):
    from .api import ip
    return ip.works_copyright(client, args.gid, args.page_num, args.page_size)


@register("ip.icp")
def _cmd_icp(args, client):
    from .api import ip
    return ip.icp_list(client, args.gid, args.page_num, args.page_size)


# ---- listed ------------------------------------------------------------

@register("listed.base")
def _cmd_listed_base(args, client):
    from .api import listed
    return listed.a_share_base(client, args.gid)


@register("listed.stock-basic")
def _cmd_listed_stock_basic(args, client):
    from .api import listed
    return listed.stock_basic(client, args.gid, args.bond_num or "", args.stock_type or "A股")


@register("listed.stock-trend")
def _cmd_listed_stock_trend(args, client):
    from .api import listed
    return listed.stock_trend(client, args.gid, args.bond_num or "", args.stock_type or "A股")


@register("listed.sec-basic")
def _cmd_listed_sec(args, client):
    from .api import listed
    return listed.sec_basic(client, args.gid)


@register("listed.corp-basic")
def _cmd_listed_corp_basic(args, client):
    from .api import listed
    return listed.corp_basic(client, args.gid)


@register("listed.corp-contact")
def _cmd_listed_corp_contact(args, client):
    from .api import listed
    return listed.corp_contact(client, args.gid)


@register("listed.corp-index")
def _cmd_listed_corp_idx(args, client):
    from .api import listed
    return listed.corp_main_index(client, args.gid)


@register("listed.top10")
def _cmd_listed_top10(args, client):
    from .api import listed
    return listed.top_ten_holder(client, args.gid, args.bond_num or "")


@register("listed.holding")
def _cmd_listed_holding(args, client):
    from .api import listed
    return listed.holding_company(client, args.gid, args.page_num, args.page_size)


@register("listed.bonus")
def _cmd_listed_bonus(args, client):
    from .api import listed
    return listed.bonus(client, args.gid, args.page_num, args.page_size)


@register("listed.core-theme")
def _cmd_listed_theme(args, client):
    from .api import listed
    return listed.core_theme(client, args.gid, args.page_num, args.page_size)


@register("listed.equity-change")
def _cmd_listed_eq_change(args, client):
    from .api import listed
    return listed.equity_change(client, args.gid, args.page_num, args.page_size)


@register("listed.issue")
def _cmd_listed_issue(args, client):
    from .api import listed
    return listed.issue_related(client, args.gid)


@register("listed.share-structure")
def _cmd_listed_share_structure(args, client):
    from .api import listed
    return listed.share_structure(client, args.gid)


@register("listed.senior-stat")
def _cmd_listed_senior_stat(args, client):
    from .api import listed
    return listed.senior_statistic(client, args.gid)


@register("listed.senior")
def _cmd_listed_senior(args, client):
    from .api import listed
    return listed.senior_executive_v2(client, args.gid, args.page_num, args.page_size)


@register("listed.senior-all")
def _cmd_listed_senior_all(args, client):
    from .api import listed
    return listed.no_repeat_senior(client, args.gid, args.page_num, args.page_size)


@register("listed.announcement")
def _cmd_listed_ann(args, client):
    from .api import listed
    return listed.announcement_list(client, args.gid, args.page_num, args.page_size)


@register("listed.ann-stat")
def _cmd_listed_ann_stat(args, client):
    from .api import listed
    return listed.announcement_statistic(client, args.gid)


@register("listed.prospectus")
def _cmd_listed_prospectus(args, client):
    from .api import listed
    return listed.prospectus(client, args.gid, args.page_num, args.page_size)


@register("listed.guarantee")
def _cmd_listed_guarantee(args, client):
    from .api import listed
    return listed.corp_guarantees(client, args.gid, args.page_num, args.page_size)


@register("listed.illegal")
def _cmd_listed_illegal(args, client):
    from .api import listed
    return listed.corp_illegals(client, args.gid, args.page_num, args.page_size)


@register("listed.financial")
def _cmd_listed_financial(args, client):
    from .api import listed
    return listed.financial_list_v2(client, args.gid)


@register("listed.financial-analysis")
def _cmd_listed_fin_analysis(args, client):
    from .api import listed
    return listed.financial_analysis(client, args.gid)


@register("listed.pledge-trend")
def _cmd_listed_pledge_trend(args, client):
    from .api import listed
    return listed.stock_pledge_trend(client, args.gid)


@register("listed.pledge-ratio")
def _cmd_listed_pledge_ratio(args, client):
    from .api import listed
    return listed.stock_pledge_ratio(client, args.gid)


@register("listed.pledge-shareholder")
def _cmd_listed_pledge_sh(args, client):
    from .api import listed
    return listed.stock_pledge_shareholder(client, args.gid)


@register("listed.pledge-detail")
def _cmd_listed_pledge_detail(args, client):
    from .api import listed
    return listed.stock_pledge_detail(client, args.gid)


# ---- business ---------------------------------------------------------

@register("business.license")
def _cmd_bus_license(args, client):
    from .api import business
    return business.license_list(client, args.gid, args.page_num, args.page_size)


@register("business.license-history")
def _cmd_bus_license_h(args, client):
    from .api import business
    return business.license_history(client, args.gid, args.page_num, args.page_size)


@register("business.recruit")
def _cmd_bus_recruit(args, client):
    from .api import business
    return business.recruitment_list(client, args.gid, args.page_num, args.page_size)


@register("business.recruit-stat")
def _cmd_bus_recruit_stat(args, client):
    from .api import business
    return business.recruitment_statistics(client, args.gid)


@register("business.weibo")
def _cmd_bus_weibo(args, client):
    from .api import business
    return business.weibo_list(client, args.gid, args.page_num, args.page_size)


@register("business.wechat")
def _cmd_bus_wechat(args, client):
    from .api import business
    return business.wechat_list(client, args.gid, args.page_num, args.page_size)


@register("business.bid")
def _cmd_bus_bid(args, client):
    from .api import business
    return business.bid_list(client, args.gid, args.page_num, args.page_size)


@register("business.check")
def _cmd_bus_check(args, client):
    from .api import business
    return business.check_list(client, args.name or args.gid, args.page_num, args.page_size)


@register("business.product-qc")
def _cmd_bus_prod_qc(args, client):
    from .api import business
    return business.product_qc(client, args.gid, args.page_num, args.page_size)


@register("business.cert-qc")
def _cmd_bus_cert_qc(args, client):
    from .api import business
    return business.certification_qc(client, args.gid, args.page_num, args.page_size)


@register("business.double-check")
def _cmd_bus_dc(args, client):
    from .api import business
    return business.double_check(client, args.gid, args.page_num, args.page_size)


@register("business.tax-credit")
def _cmd_bus_tax(args, client):
    from .api import business
    return business.tax_credit(client, args.gid, args.page_num, args.page_size)


@register("business.taxpayer")
def _cmd_bus_taxpayer(args, client):
    from .api import business
    return business.taxpayer(client, args.gid, args.page_num, args.page_size)


@register("business.certificate")
def _cmd_bus_cert(args, client):
    from .api import business
    return business.certificate_list(client, args.gid, args.page_num, args.page_size)


@register("business.cert-detail")
def _cmd_bus_cert_detail(args, client):
    from .api import business
    return business.certificate_detail(client, args.gid)


@register("business.cert-chart")
def _cmd_bus_cert_chart(args, client):
    from .api import business
    return business.certificate_chart(client, args.gid)


@register("business.cert-menu")
def _cmd_bus_cert_menu(args, client):
    from .api import business
    return business.certificate_menu(client)


@register("business.land")
def _cmd_bus_land(args, client):
    from .api import business
    return business.land_publicity(client, args.gid, args.page_num, args.page_size)


@register("business.purchase-land")
def _cmd_bus_purchase(args, client):
    from .api import business
    return business.purchase_land(client, args.gid, args.page_num, args.page_size)


@register("business.import-export")
def _cmd_bus_ie(args, client):
    from .api import business
    return business.import_export(client, args.gid, args.page_num, args.page_size)


@register("business.standard")
def _cmd_bus_std(args, client):
    from .api import business
    return business.standard_list(client, args.gid, args.page_num, args.page_size)


@register("business.ranking")
def _cmd_bus_ranking(args, client):
    from .api import business
    return business.ranking_company(client, args.gid, args.year or "", args.page_num, args.page_size)


@register("business.ranking-human")
def _cmd_bus_ranking_h(args, client):
    from .api import business
    return business.ranking_human(client, args.hgid, args.cgid, args.page_num, args.page_size)


@register("business.announcement-report")
def _cmd_bus_ann_report(args, client):
    from .api import business
    return business.announcement_report(client, args.gid)


@register("business.supply")
def _cmd_bus_supply(args, client):
    from .api import business
    return business.supply_summary(client, args.gid, args.page_num, args.page_size)


@register("business.client")
def _cmd_bus_client(args, client):
    from .api import business
    return business.client_summary(client, args.gid, args.page_num, args.page_size)


@register("business.debt-credit")
def _cmd_bus_debt_cred(args, client):
    from .api import business
    return business.debt_credit_overview(client, args.gid)


# ---- dev ---------------------------------------------------------------

@register("dev.financing")
def _cmd_dev_fin(args, client):
    from .api import dev
    return dev.financing_history(client, args.gid, args.page_num, args.page_size)


@register("dev.team")
def _cmd_dev_team(args, client):
    from .api import dev
    return dev.team_members(client, args.gid, args.page_num, args.page_size)


@register("dev.competitor")
def _cmd_dev_comp(args, client):
    from .api import dev
    return dev.competitors(client, args.gid, args.page_num, args.page_size)


@register("dev.investor")
def _cmd_dev_inv(args, client):
    from .api import dev
    return dev.investors(client, args.gid, args.page_num, args.page_size)


@register("dev.business-line")
def _cmd_dev_biz(args, client):
    from .api import dev
    return dev.business_lines(client, args.gid, args.page_num, args.page_size)


@register("dev.science-tech")
def _cmd_dev_sci(args, client):
    from .api import dev
    return dev.science_tech(client, args.gid)


@register("dev.honor")
def _cmd_dev_honor(args, client):
    from .api import dev
    return dev.honors(client, args.gid, args.page_num, args.page_size)


# ---- news --------------------------------------------------------------

@register("news.list")
def _cmd_news_list(args, client):
    from .api import news
    return news.company_news(client, args.gid, args.page_num, args.page_size)


@register("news.hot")
def _cmd_news_hot(args, client):
    from .api import news
    return news.hot_news(client, args.gid)


@register("news.sentiment-ratio")
def _cmd_news_ratio(args, client):
    from .api import news
    return news.sentiment_ratio(client, args.gid)


@register("news.sentiment-trend")
def _cmd_news_trend(args, client):
    from .api import news
    return news.sentiment_trend(client, args.gid)


@register("news.related-top")
def _cmd_news_related(args, client):
    from .api import news
    return news.related_top_companies(client, args.gid)


@register("news.human")
def _cmd_news_human(args, client):
    from .api import news
    return news.human_news(client, args.hgid, args.cgid, args.page_num, args.page_size)


@register("news.flash")
def _cmd_news_flash(args, client):
    from .api import news
    return news.news_flash(client, page_size=args.page_size or 10)


# ---- human -------------------------------------------------------------

@register("human.detail")
def _cmd_human_detail(args, client):
    from .api import human
    return human.detail_modules(client, args.hgid, args.cgid)


@register("human.risk")
def _cmd_human_risk(args, client):
    from .api import human
    return human.risk_panel(client, args.hgid, args.cgid)


@register("human.partner")
def _cmd_human_partner(args, client):
    from .api import human
    return human.partner(client, args.hgid, args.cgid, args.page_num, args.page_size)


@register("human.office")
def _cmd_human_office(args, client):
    from .api import human
    return human.office_detail(client, args.hgid, args.cgid, args.page_num, args.page_size)


@register("human.analysis")
def _cmd_human_analysis(args, client):
    from .api import human
    return human.analysis_config(client, args.hgid, args.cgid)


@register("human.employment")
def _cmd_human_employment(args, client):
    from .api import human
    return human.employment_all(client, args.hgid, args.cgid)


# ---- group -------------------------------------------------------------

@register("group.tags")
def _cmd_group_tags(args, client):
    from .api import group
    return group.tag_list(client, args.pid)


@register("group.list")
def _cmd_group_list(args, client):
    from .api import group
    return group.group_list(client, args.pid, args.hgid, args.cgid, args.page_num, args.page_size)


# ---- similar -----------------------------------------------------------

@register("similar.same-phone")
def _cmd_sim_phone(args, client):
    from .api import similar
    return similar.same_phone(client, args.gid, args.page_num, args.page_size)


@register("similar.similar")
def _cmd_sim_similar(args, client):
    from .api import similar
    return similar.similar_company(client, args.gid, args.page_num, args.page_size)


@register("similar.industry")
def _cmd_sim_industry(args, client):
    from .api import similar
    return similar.same_industry(client, args.gid)


@register("similar.city")
def _cmd_sim_city(args, client):
    from .api import similar
    return similar.same_city(client, args.gid)


@register("similar.related")
def _cmd_sim_related(args, client):
    from .api import similar
    return similar.related(client, args.gid)


@register("similar.new")
def _cmd_sim_new(args, client):
    from .api import similar
    return similar.new_company(client, args.gid)


@register("similar.hot")
def _cmd_sim_hot(args, client):
    from .api import similar
    return similar.hot(client, args.gid)


# ---- monitor -----------------------------------------------------------

@register("monitor.state")
def _cmd_mon_state(args, client):
    from .api import monitor
    return monitor.focus_state(client, args.gid)


@register("monitor.check")
def _cmd_mon_check(args, client):
    from .api import monitor
    return monitor.check_monitor(client, args.gid)


@register("monitor.dynamic")
def _cmd_mon_dynamic(args, client):
    from .api import monitor
    return monitor.dynamic_list(client, args.page_num, args.page_size)


@register("monitor.brief")
def _cmd_mon_brief(args, client):
    from .api import monitor
    return monitor.brief_dynamic(client, args.gid)


@register("monitor.focus-list")
def _cmd_mon_focus(args, client):
    from .api import monitor
    return monitor.my_focus_list(client, page_num=args.page_num, page_size=args.page_size)


@register("monitor.visitors")
def _cmd_mon_visitors(args, client):
    from .api import monitor
    return monitor.visitors_chart(client, args.gid)


# ---- batch -------------------------------------------------------------

@register("batch.record-list")
def _cmd_batch_rec_list(args, client):
    from .api import batch
    return batch.record_list(client)


@register("batch.record-detail")
def _cmd_batch_rec_detail(args, client):
    from .api import batch
    return batch.record_detail(client, args.excel_id)


@register("batch.state")
def _cmd_batch_state(args, client):
    from .api import batch
    return batch.state(client, args.excel_id)


@register("batch.example")
def _cmd_batch_example(args, client):
    from .api import batch
    return batch.example(client)


@register("batch.excel-list")
def _cmd_batch_excel(args, client):
    from .api import batch
    return batch.excel_list(client, args.excel_id, args.page_num)


@register("batch.match")
def _cmd_batch_match(args, client):
    from .api import batch
    text = args.text
    if not text and args.file:
        text = Path(args.file).read_text()
    if not text:
        raise UsageError("需要 --text='...' 或 --file=<path>")
    return batch.match_by_text(client, text)


@register("batch.dim-info")
def _cmd_batch_dim(args, client):
    from .api import batch
    return batch.dim_info(client)


@register("batch.export-fields")
def _cmd_batch_export(args, client):
    from .api import batch
    return batch.export_fields(client, args.excel_id)


# ---- raw ---------------------------------------------------------------

@register("raw.get")
def _cmd_raw_get(args, client):
    from .api import raw
    params = {}
    if args.query:
        for kv in args.query:
            if "=" in kv:
                k, v = kv.split("=", 1)
                params[k] = v
    return raw.raw_get(client, args.host, args.path, params=params)


@register("raw.post")
def _cmd_raw_post(args, client):
    from .api import raw
    body = None
    if args.data:
        body = jsonlib.loads(args.data)
    elif args.file:
        body = jsonlib.loads(Path(args.file).read_text())
    return raw.raw_post(client, args.host, args.path, body=body)


# ---- argparse wiring --------------------------------------------------


def _common_parser() -> argparse.ArgumentParser:
    """Parent parser with global flags — shared between top level and every subcommand."""
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--token", default=None, help="X-AUTH-TOKEN (JWT)")
    common.add_argument("--tycid", default=None, help="X-TYCID (device UUID)")
    common.add_argument("--fmt", default="json", choices=["json", "pretty", "md", "csv", "tsv", "yaml", "raw"])
    common.add_argument("--chart", default=None, choices=["ascii", "png", "html"])
    common.add_argument("--png", default=None)
    common.add_argument("--verbose", "-v", action="store_true", default=False)
    common.add_argument("--debug", action="store_true", default=False)
    common.add_argument("--rate", type=float, default=None)
    common.add_argument("--timeout", type=float, default=30.0)
    common.add_argument("--retries", type=int, default=3)
    return common


def _build_parser() -> argparse.ArgumentParser:
    common = _common_parser()
    p = argparse.ArgumentParser(
        prog="tyc",
        description="天眼查背调 CLI — 企业/个人/集团完整查询工具",
        parents=[common],
    )

    sub = p.add_subparsers(dest="command", required=True)

    # Monkey-patch add_parser so every subparser (and nested) inherits `common`.
    _orig_add_parser = sub.add_parser
    def _add_parser(name, **kw):
        kw.setdefault("parents", [common])
        sp = _orig_add_parser(name, **kw)
        # Recursively patch any nested subparsers created on sp.
        _orig_sub = sp.add_subparsers
        def _wrapped_sub(**skw):
            sgroup = _orig_sub(**skw)
            _orig_add = sgroup.add_parser
            def _nested(name2, **kw2):
                kw2.setdefault("parents", [common])
                return _orig_add(name2, **kw2)
            sgroup.add_parser = _nested
            return sgroup
        sp.add_subparsers = _wrapped_sub
        return sp
    sub.add_parser = _add_parser

    def add_paged(sp):
        sp.add_argument("--page-num", type=int, default=1, dest="page_num")
        sp.add_argument("--page-size", type=int, default=10, dest="page_size")

    def add_gid(sp):
        sp.add_argument("gid", help="公司 GID (数字 ID,可从 URL 或 search 结果获取)")

    def add_human(sp):
        sp.add_argument("hgid", help="人员 Graph ID")
        sp.add_argument("cgid", help="关联公司 GID")

    # auth group
    auth = sub.add_parser("auth", help="认证管理")
    auth_sub = auth.add_subparsers(dest="action", required=True)
    # auth set: skip parent inheritance because --token/--tycid conflict.
    auth_set = auth_sub.add_parser("set", parents=[])
    auth_set.add_argument("--token", required=True, help="X-AUTH-TOKEN")
    auth_set.add_argument("--tycid", required=True, help="X-TYCID")
    auth_set.set_defaults(_cmd="auth.set", fmt="json", chart=None, png=None,
                          verbose=False, debug=False, rate=None, timeout=30.0, retries=3)
    auth_check = auth_sub.add_parser("check")
    auth_check.add_argument("--no-vip-probe", action="store_true", dest="no_vip_probe",
                             help="跳过 VIP 在线探测(纯本地 JWT 检查)")
    auth_check.set_defaults(_cmd="auth.check")
    auth_clear = auth_sub.add_parser("clear"); auth_clear.set_defaults(_cmd="auth.clear")
    auth_who = auth_sub.add_parser("whoami"); auth_who.set_defaults(_cmd="auth.whoami")
    auth_rights = auth_sub.add_parser("rights"); auth_rights.set_defaults(_cmd="auth.rights")
    auth_sys = auth_sub.add_parser("sys-config"); auth_sys.set_defaults(_cmd="auth.sys-config")

    ver = sub.add_parser("version"); ver.set_defaults(_cmd="version")

    cp = sub.add_parser("completion", help="输出 shell 补全脚本")
    cp.add_argument("shell", choices=["bash", "zsh"])
    cp.set_defaults(_cmd="completion")

    eps = sub.add_parser("endpoints", help="列出所有内置接口")
    eps.add_argument("--category", help="过滤分类")
    eps.add_argument("--search", help="按关键字搜索")
    eps.set_defaults(_cmd="endpoints")

    dc = sub.add_parser("docs", help="查看接口详细文档(按 id/path/关键词查询)")
    dc.add_argument("query", help="endpoint id / path 或关键词")
    dc.set_defaults(_cmd="docs")

    # search
    sr = sub.add_parser("search", help="搜索")
    srs = sr.add_subparsers(dest="action", required=True)
    sr_sug = srs.add_parser("suggest"); sr_sug.add_argument("keyword"); sr_sug.set_defaults(_cmd="search.suggest")
    sr_co = srs.add_parser("company"); sr_co.add_argument("keyword"); add_paged(sr_co); sr_co.set_defaults(_cmd="search.company")
    sr_f = srs.add_parser("filters"); sr_f.set_defaults(_cmd="search.filters")

    # company
    co = sub.add_parser("company", help="公司基本信息")
    co_s = co.add_subparsers(dest="action", required=True)
    for action, cmd in [
        ("detail", "company.detail"), ("base", "company.base"), ("info", "company.info"),
        ("snapshot", "company.snapshot"), ("realtime", "company.realtime"),
        ("peer", "company.peer"), ("atlas", "company.atlas"),
        ("phones", "company.phones"), ("pv", "company.pv"),
    ]:
        sp = co_s.add_parser(action); add_gid(sp); sp.set_defaults(_cmd=cmd)
    sp = co_s.add_parser("suspected"); add_gid(sp); add_paged(sp); sp.set_defaults(_cmd="company.suspected")
    sp = co_s.add_parser("banner"); sp.set_defaults(_cmd="company.banner")

    # equity
    eq = sub.add_parser("equity", help="股权 / 股东 / 投资 / 分支")
    eq_s = eq.add_subparsers(dest="action", required=True)
    for action, cmd in [
        ("shareholders", "equity.shareholders"), ("branches", "equity.branches"),
        ("invest", "equity.invest"), ("control", "equity.control"),
        ("beneficiary", "equity.beneficiary"), ("change", "equity.change"),
        ("contribution", "equity.contribution"), ("stock-change", "equity.stock-change"),
    ]:
        sp = eq_s.add_parser(action); add_gid(sp); add_paged(sp); sp.set_defaults(_cmd=cmd)
    for action, cmd in [("actual", "equity.actual"), ("reg-capital", "equity.reg-capital")]:
        sp = eq_s.add_parser(action); add_gid(sp); sp.set_defaults(_cmd=cmd)

    # annual
    an = sub.add_parser("annual", help="年报")
    an_s = an.add_subparsers(dest="action", required=True)
    sp = an_s.add_parser("all"); add_gid(sp); sp.set_defaults(_cmd="annual.all")
    sp = an_s.add_parser("list"); add_gid(sp); add_paged(sp); sp.set_defaults(_cmd="annual.list")
    sp = an_s.add_parser("detail"); add_gid(sp); sp.add_argument("report_id"); add_paged(sp); sp.set_defaults(_cmd="annual.detail")

    # judicial
    ju = sub.add_parser("judicial", help="司法风险")
    ju_s = ju.add_subparsers(dest="action", required=True)
    for action, cmd in [
        ("case", "judicial.case"), ("court-notice", "judicial.court-notice"),
        ("court-register", "judicial.court-register"),
        ("court-announcement", "judicial.court-announcement"),
        ("lawsuit", "judicial.lawsuit"), ("litigation", "judicial.litigation"),
    ]:
        sp = ju_s.add_parser(action); add_gid(sp); add_paged(sp); sp.set_defaults(_cmd=cmd)
    for action, cmd in [
        ("analysis", "judicial.analysis"), ("lawsuit-stat", "judicial.lawsuit-stat"),
        ("case-num", "judicial.case-num"), ("case-amount", "judicial.case-amount"),
        ("case-trends", "judicial.case-trends"), ("case-identity", "judicial.case-identity"),
        ("case-type", "judicial.case-type"), ("case-reason", "judicial.case-reason"),
        ("case-location", "judicial.case-location"),
    ]:
        sp = ju_s.add_parser(action); add_gid(sp); sp.set_defaults(_cmd=cmd)

    # history
    hi = sub.add_parser("history", help="历史信息")
    hi_s = hi.add_subparsers(dest="action", required=True)
    for action, cmd in [
        ("commerce", "history.commerce"), ("staff", "history.staff"),
        ("holders", "history.holders"),
    ]:
        sp = hi_s.add_parser(action); add_gid(sp); sp.set_defaults(_cmd=cmd)
    for action, cmd in [
        ("officer", "history.officer"), ("foreign-invest", "history.foreign-invest"),
        ("lawsuit", "history.lawsuit"), ("court-register", "history.court-register"),
        ("hearing", "history.hearing"), ("executed", "history.executed"),
    ]:
        sp = hi_s.add_parser(action); add_gid(sp); add_paged(sp); sp.set_defaults(_cmd=cmd)
    for action, cmd in [
        ("human-legal", "history.human-legal"), ("human-holder", "history.human-holder"),
        ("human-officer", "history.human-officer"), ("human-positions", "history.human-positions"),
    ]:
        sp = hi_s.add_parser(action); add_human(sp); add_paged(sp); sp.set_defaults(_cmd=cmd)

    # ip
    ip_parser = sub.add_parser("ip", help="知识产权")
    ip_s = ip_parser.add_subparsers(dest="action", required=True)
    for action, cmd in [
        ("patent", "ip.patent"), ("trademark", "ip.trademark"),
        ("trademark-doc", "ip.trademark-doc"),
        ("software", "ip.software"), ("copyright", "ip.copyright"),
        ("icp", "ip.icp"),
    ]:
        sp = ip_s.add_parser(action); add_gid(sp); add_paged(sp); sp.set_defaults(_cmd=cmd)
    for action, cmd in [("patent-stat", "ip.patent-stat"), ("trademark-stat", "ip.trademark-stat")]:
        sp = ip_s.add_parser(action); add_gid(sp); sp.set_defaults(_cmd=cmd)

    # listed
    ls = sub.add_parser("listed", help="上市公司")
    ls_s = ls.add_subparsers(dest="action", required=True)
    for action, cmd in [
        ("base", "listed.base"), ("sec-basic", "listed.sec-basic"),
        ("corp-basic", "listed.corp-basic"), ("corp-contact", "listed.corp-contact"),
        ("corp-index", "listed.corp-index"),
        ("issue", "listed.issue"), ("share-structure", "listed.share-structure"),
        ("senior-stat", "listed.senior-stat"), ("ann-stat", "listed.ann-stat"),
        ("financial", "listed.financial"), ("financial-analysis", "listed.financial-analysis"),
        ("pledge-trend", "listed.pledge-trend"), ("pledge-ratio", "listed.pledge-ratio"),
        ("pledge-shareholder", "listed.pledge-shareholder"),
    ]:
        sp = ls_s.add_parser(action); add_gid(sp); sp.set_defaults(_cmd=cmd)
    # top10 optionally takes --bond-num
    sp = ls_s.add_parser("top10"); add_gid(sp)
    sp.add_argument("--bond-num", default="", dest="bond_num")
    sp.set_defaults(_cmd="listed.top10")
    for action, cmd in [
        ("stock-basic", "listed.stock-basic"), ("stock-trend", "listed.stock-trend"),
    ]:
        sp = ls_s.add_parser(action); add_gid(sp)
        sp.add_argument("--bond-num", default="", dest="bond_num")
        sp.add_argument("--stock-type", default="A股", dest="stock_type")
        sp.set_defaults(_cmd=cmd)
    for action, cmd in [
        ("holding", "listed.holding"), ("bonus", "listed.bonus"),
        ("core-theme", "listed.core-theme"), ("equity-change", "listed.equity-change"),
        ("senior", "listed.senior"), ("senior-all", "listed.senior-all"),
        ("announcement", "listed.announcement"),
        ("prospectus", "listed.prospectus"), ("guarantee", "listed.guarantee"),
        ("illegal", "listed.illegal"), ("pledge-detail", "listed.pledge-detail"),
    ]:
        sp = ls_s.add_parser(action); add_gid(sp); add_paged(sp); sp.set_defaults(_cmd=cmd)

    # business
    bu = sub.add_parser("business", help="经营状态")
    bu_s = bu.add_subparsers(dest="action", required=True)
    for action, cmd in [
        ("license", "business.license"), ("license-history", "business.license-history"),
        ("recruit", "business.recruit"), ("weibo", "business.weibo"),
        ("wechat", "business.wechat"), ("bid", "business.bid"),
        ("product-qc", "business.product-qc"), ("cert-qc", "business.cert-qc"),
        ("double-check", "business.double-check"), ("tax-credit", "business.tax-credit"),
        ("taxpayer", "business.taxpayer"), ("certificate", "business.certificate"),
        ("land", "business.land"), ("purchase-land", "business.purchase-land"),
        ("import-export", "business.import-export"), ("standard", "business.standard"),
        ("supply", "business.supply"), ("client", "business.client"),
    ]:
        sp = bu_s.add_parser(action); add_gid(sp); add_paged(sp); sp.set_defaults(_cmd=cmd)
    sp = bu_s.add_parser("ranking"); add_gid(sp); sp.add_argument("--year", default="")
    add_paged(sp); sp.set_defaults(_cmd="business.ranking")
    sp = bu_s.add_parser("ranking-human"); add_human(sp); add_paged(sp); sp.set_defaults(_cmd="business.ranking-human")
    for action, cmd in [
        ("recruit-stat", "business.recruit-stat"),
        ("cert-detail", "business.cert-detail"), ("cert-chart", "business.cert-chart"),
        ("announcement-report", "business.announcement-report"),
        ("debt-credit", "business.debt-credit"),
    ]:
        sp = bu_s.add_parser(action); add_gid(sp); sp.set_defaults(_cmd=cmd)
    sp = bu_s.add_parser("cert-menu"); sp.set_defaults(_cmd="business.cert-menu")
    sp = bu_s.add_parser("check"); sp.add_argument("name"); sp.add_argument("--gid", default=""); add_paged(sp); sp.set_defaults(_cmd="business.check")

    # dev
    dv = sub.add_parser("dev", help="发展 / 融资 / 荣誉")
    dv_s = dv.add_subparsers(dest="action", required=True)
    for action, cmd in [
        ("financing", "dev.financing"), ("team", "dev.team"),
        ("competitor", "dev.competitor"), ("investor", "dev.investor"),
        ("business-line", "dev.business-line"), ("honor", "dev.honor"),
    ]:
        sp = dv_s.add_parser(action); add_gid(sp); add_paged(sp); sp.set_defaults(_cmd=cmd)
    sp = dv_s.add_parser("science-tech"); add_gid(sp); sp.set_defaults(_cmd="dev.science-tech")

    # news
    ns = sub.add_parser("news", help="舆情 / 新闻")
    ns_s = ns.add_subparsers(dest="action", required=True)
    for action, cmd in [
        ("list", "news.list"),
    ]:
        sp = ns_s.add_parser(action); add_gid(sp); add_paged(sp); sp.set_defaults(_cmd=cmd)
    for action, cmd in [
        ("hot", "news.hot"), ("sentiment-ratio", "news.sentiment-ratio"),
        ("sentiment-trend", "news.sentiment-trend"), ("related-top", "news.related-top"),
    ]:
        sp = ns_s.add_parser(action); add_gid(sp); sp.set_defaults(_cmd=cmd)
    sp = ns_s.add_parser("human"); add_human(sp); add_paged(sp); sp.set_defaults(_cmd="news.human")
    sp = ns_s.add_parser("flash"); add_paged(sp); sp.set_defaults(_cmd="news.flash")

    # human
    hu = sub.add_parser("human", help="个人背调")
    hu_s = hu.add_subparsers(dest="action", required=True)
    for action, cmd in [
        ("detail", "human.detail"), ("risk", "human.risk"),
        ("analysis", "human.analysis"), ("employment", "human.employment"),
    ]:
        sp = hu_s.add_parser(action); add_human(sp); sp.set_defaults(_cmd=cmd)
    for action, cmd in [("partner", "human.partner"), ("office", "human.office")]:
        sp = hu_s.add_parser(action); add_human(sp); add_paged(sp); sp.set_defaults(_cmd=cmd)

    # group
    gr = sub.add_parser("group", help="集团")
    gr_s = gr.add_subparsers(dest="action", required=True)
    sp = gr_s.add_parser("tags"); sp.add_argument("pid"); sp.set_defaults(_cmd="group.tags")
    sp = gr_s.add_parser("list"); sp.add_argument("pid"); add_human(sp); add_paged(sp); sp.set_defaults(_cmd="group.list")

    # similar
    si = sub.add_parser("similar", help="相似/同行/推荐")
    si_s = si.add_subparsers(dest="action", required=True)
    for action, cmd in [("same-phone", "similar.same-phone"), ("similar", "similar.similar")]:
        sp = si_s.add_parser(action); add_gid(sp); add_paged(sp); sp.set_defaults(_cmd=cmd)
    for action, cmd in [
        ("industry", "similar.industry"), ("city", "similar.city"),
        ("related", "similar.related"), ("new", "similar.new"), ("hot", "similar.hot"),
    ]:
        sp = si_s.add_parser(action); add_gid(sp); sp.set_defaults(_cmd=cmd)

    # monitor
    mo = sub.add_parser("monitor", help="监控 / 关注")
    mo_s = mo.add_subparsers(dest="action", required=True)
    for action, cmd in [
        ("state", "monitor.state"), ("check", "monitor.check"),
        ("brief", "monitor.brief"), ("visitors", "monitor.visitors"),
    ]:
        sp = mo_s.add_parser(action); add_gid(sp); sp.set_defaults(_cmd=cmd)
    sp = mo_s.add_parser("dynamic"); add_paged(sp); sp.set_defaults(_cmd="monitor.dynamic")
    sp = mo_s.add_parser("focus-list"); add_paged(sp); sp.set_defaults(_cmd="monitor.focus-list")

    # batch
    ba = sub.add_parser("batch", help="批量查")
    ba_s = ba.add_subparsers(dest="action", required=True)
    sp = ba_s.add_parser("record-list"); sp.set_defaults(_cmd="batch.record-list")
    sp = ba_s.add_parser("dim-info"); sp.set_defaults(_cmd="batch.dim-info")
    sp = ba_s.add_parser("example"); sp.set_defaults(_cmd="batch.example")
    for action, cmd in [
        ("record-detail", "batch.record-detail"), ("state", "batch.state"),
        ("export-fields", "batch.export-fields"),
    ]:
        sp = ba_s.add_parser(action); sp.add_argument("excel_id"); sp.set_defaults(_cmd=cmd)
    sp = ba_s.add_parser("excel-list"); sp.add_argument("excel_id"); add_paged(sp); sp.set_defaults(_cmd="batch.excel-list")
    sp = ba_s.add_parser("match"); sp.add_argument("--text", default=""); sp.add_argument("--file", default=""); sp.set_defaults(_cmd="batch.match")

    # raw
    rw = sub.add_parser("raw", help="任意接口直调")
    rw_s = rw.add_subparsers(dest="action", required=True)
    sp = rw_s.add_parser("get")
    sp.add_argument("host"); sp.add_argument("path")
    sp.add_argument("--query", "-q", action="append", default=[], help="k=v query param, repeatable")
    sp.set_defaults(_cmd="raw.get")
    sp = rw_s.add_parser("post")
    sp.add_argument("host"); sp.add_argument("path")
    sp.add_argument("--data", "-d", default="", help="JSON body as string")
    sp.add_argument("--file", default="", help="read JSON body from file")
    sp.set_defaults(_cmd="raw.post")

    # dossier (combined report)
    ds = sub.add_parser("dossier", help="组合背调报告")
    ds_s = ds.add_subparsers(dest="action", required=True)
    def _ds(name):
        sp = ds_s.add_parser(name)
        sp.add_argument("--dry-run", action="store_true", dest="dry_run",
                        help="只输出将要调用的接口清单,不真正请求网络")
        return sp
    sp = _ds("company"); add_gid(sp); sp.set_defaults(_cmd="dossier.company")
    sp = _ds("human"); add_human(sp); sp.set_defaults(_cmd="dossier.human")
    sp = _ds("risk"); add_gid(sp); sp.set_defaults(_cmd="dossier.risk")

    return p


_RESOLVE_SKIP = {
    "auth.set", "auth.check", "auth.clear", "auth.whoami", "auth.rights",
    "auth.sys-config", "version", "endpoints", "search.suggest", "search.company",
    "search.filters", "company.banner", "batch.record-list", "batch.dim-info",
    "batch.example", "batch.match", "raw.get", "raw.post", "monitor.dynamic",
    "monitor.focus-list", "news.flash",
}


def _resolve_inputs(cmd_name: str, args, client):
    """Normalize user-facing identifiers (gid / hgid / cgid) to canonical numeric ids.

    Runs before the actual command handler so every command benefits from
    URL / name parsing without duplicating logic.
    """
    if cmd_name in _RESOLVE_SKIP:
        return
    if getattr(args, "dry_run", False):
        return  # skip network lookup when just previewing
    from . import resolve
    # Company gid
    if hasattr(args, "gid") and args.gid and not resolve.looks_like_gid(args.gid):
        args.gid = resolve.resolve_company_gid(client, args.gid)
    # human pair
    if hasattr(args, "hgid") and hasattr(args, "cgid"):
        args.hgid, args.cgid = resolve.resolve_human(client, args.hgid, args.cgid)


def _run_command(cmd_name: str, args, client) -> Any:
    handler = _HANDLERS.get(cmd_name)
    if handler is None:
        # Try dossier commands (lazy import to avoid cycles)
        if cmd_name.startswith("dossier."):
            _resolve_inputs(cmd_name, args, client)
            from . import dossier
            return dossier.run(cmd_name, args, client)
        raise UsageError(f"unknown command: {cmd_name}")
    _resolve_inputs(cmd_name, args, client)
    return handler(args, client)


def _maybe_render_chart(cmd_name: str, data: Any, args) -> None:
    """Best-effort chart renderer for distribution/trend-style commands.

    Reads generic shapes:
      - list of {name/label, value/count}
      - dict {labels: [...], values: [...]}
      - list of {year, count}
    """
    from . import charts

    labels, values = _extract_series(data)
    if not labels or not values:
        return
    title_map = {
        "judicial.case-num": "案件数量分布",
        "judicial.case-amount": "案件金额分布",
        "judicial.case-trends": "案件趋势",
        "judicial.case-identity": "当事人身份分布",
        "judicial.case-type": "案件类型分布",
        "judicial.case-reason": "案由分布",
        "judicial.case-location": "地区分布",
        "news.sentiment-ratio": "舆情情感比",
        "news.sentiment-trend": "舆情趋势",
        "ip.patent-stat": "专利统计",
        "ip.trademark-stat": "商标统计",
    }
    title = title_map.get(cmd_name, cmd_name)
    mode = args.chart
    png = args.png
    if png and not mode:
        mode = "png"
    if mode == "png":
        if "trend" in cmd_name or "trends" in cmd_name:
            charts.render_line(labels, values, title=title, png=png)
        elif "ratio" in cmd_name:
            charts.render_pie(labels, values, title=title, png=png)
        else:
            charts.render_bar(labels, values, title=title, png=png)
    else:
        if "ratio" in cmd_name:
            charts.render_pie(labels, values, title=title)
        elif "trend" in cmd_name or "trends" in cmd_name:
            charts.render_line(labels, values, title=title, ascii=(mode == "ascii"))
        else:
            charts.render_bar(labels, values, title=title, ascii=(mode == "ascii"))


_LIST_KEYS = (
    "statisticGraphData", "items", "list", "data", "distribute", "dist",
    "result", "trendList", "distributionList",
)


def _extract_series(data):
    """Try common TYC response shapes to extract (labels, values).

    Handles shapes like:
      - {typeGraph: {statisticGraphData: [{desc, num}]}}
      - {result: [{name, count}]}
      - {labels: [...], values: [...]}
      - [{year: 2023, count: 5}, ...]
    """
    if data is None:
        return [], []
    if isinstance(data, dict):
        # Try nested graph objects (TYC-specific pattern)
        for k, v in data.items():
            if isinstance(v, dict) and any(lk in v for lk in _LIST_KEYS):
                out = _extract_series(v)
                if out[0]:
                    return out
        # Try list under a known key
        for k in _LIST_KEYS:
            if k in data and isinstance(data[k], list):
                out = _extract_series(data[k])
                if out[0]:
                    return out
        labels = data.get("labels") or data.get("names") or data.get("xAxis")
        values = data.get("values") or data.get("counts") or data.get("yAxis")
        if labels and values and len(labels) == len(values):
            return labels, values
        # dict of {label: value}
        if data and all(isinstance(v, (int, float)) for v in data.values()):
            return list(data.keys()), list(data.values())
    if isinstance(data, list) and data and isinstance(data[0], dict):
        labels, values = [], []
        for item in data:
            label = (
                item.get("desc") or item.get("name") or item.get("label")
                or item.get("type") or item.get("year") or item.get("title")
                or item.get("category") or item.get("typeName") or item.get("text")
            )
            value = (
                item.get("num") or item.get("count") or item.get("value")
                or item.get("total") or item.get("amount") or item.get("percent")
            )
            if isinstance(value, str):
                try:
                    value = float(value.rstrip("%"))
                except ValueError:
                    value = None
            if label is not None and isinstance(value, (int, float)):
                labels.append(str(label))
                values.append(value)
        return labels, values
    return [], []


_GLOBAL_FLAGS = {"token", "tycid", "fmt", "chart", "png", "verbose", "debug", "rate", "timeout", "retries"}


def _parse_args_merged(parser, argv):
    """Parse args while preserving top-level globals that would otherwise be
    overwritten by subparser defaults (argparse parents gotcha)."""
    # First pass: get top-level values (stop at first positional = subcommand).
    # We can't easily re-run parser in two phases because subparsers are required,
    # so we do the simpler fix: parse normally, then re-scan argv for global
    # flags and restore their values if they came before the subcommand.
    args = parser.parse_args(argv)
    raw_argv = argv if argv is not None else sys.argv[1:]
    # Find subcommand index
    sub_idx = None
    for i, a in enumerate(raw_argv):
        if a in {
            "auth", "version", "endpoints", "docs", "completion", "search",
            "company", "equity", "annual", "judicial", "history", "ip",
            "listed", "business", "dev", "news", "human", "group", "similar",
            "monitor", "batch", "raw", "dossier",
        }:
            sub_idx = i
            break
    if sub_idx is None:
        return args
    prefix = raw_argv[:sub_idx]
    # Walk prefix looking for --flag or --flag=value or --flag value forms.
    i = 0
    while i < len(prefix):
        tok = prefix[i]
        if tok.startswith("--"):
            key = tok.lstrip("-").split("=")[0].replace("-", "_")
            if key in _GLOBAL_FLAGS:
                if "=" in tok:
                    val = tok.split("=", 1)[1]
                    _apply_global(args, key, val)
                    i += 1
                    continue
                # Bool flag or needs next arg
                if key in ("verbose", "debug"):
                    setattr(args, key, True)
                    i += 1
                    continue
                if i + 1 < len(prefix):
                    val = prefix[i + 1]
                    _apply_global(args, key, val)
                    i += 2
                    continue
        elif tok.startswith("-") and tok in ("-v",):
            args.verbose = True
            i += 1
            continue
        i += 1
    return args


def _apply_global(args, key, val):
    # Coerce types for numeric globals
    if key in ("timeout", "rate"):
        try:
            val = float(val)
        except ValueError:
            return
    elif key == "retries":
        try:
            val = int(val)
        except ValueError:
            return
    setattr(args, key, val)


def main(argv: list[str] | None = None) -> int:
    parser = _build_parser()
    args = _parse_args_merged(parser, argv)

    if args.debug:
        log.set_level("debug")
    elif args.verbose:
        log.set_level("debug")

    fmt = args.fmt
    cmd_name = getattr(args, "_cmd", None)
    if cmd_name is None:
        parser.print_help()
        return EXIT_USAGE

    client: Client | None = None
    needs_auth = cmd_name not in (
        "auth.set", "auth.check", "auth.clear", "version", "endpoints", "completion", "docs",
    ) and not getattr(args, "dry_run", False)
    if needs_auth:
        auth = config.load_auth(args.token, args.tycid)
        if not auth.is_set():
            return output.emit_error(AuthMissingError("未登记凭证"))
        client = Client(
            token=auth.token,
            tycid=auth.tycid,
            rate=args.rate,
            timeout=args.timeout,
            retries=args.retries,
        )

    try:
        data = _run_command(cmd_name, args, client)
        if data is _RAW_WRITTEN:
            return EXIT_OK
        meta = {"command": cmd_name}
        # Render charts for supported distribution-style commands when --chart is set.
        if args.chart or args.png:
            _maybe_render_chart(cmd_name, data, args)
        # Special: dossier commands get a bespoke markdown renderer
        if fmt == "md" and cmd_name.startswith("dossier."):
            from . import report
            md_text = report.render(cmd_name, data)
            if md_text:
                sys.stdout.write(md_text)
                return EXIT_OK
        output.emit_success(data, fmt=fmt, meta=meta)
        return EXIT_OK
    except TycError as e:
        return output.emit_error(e, meta={"command": cmd_name})
    except KeyboardInterrupt:
        sys.stderr.write("interrupted\n")
        return 130
    except Exception as e:
        log.debug(f"unhandled: {e!r}")
        return output.emit_error(e, meta={"command": cmd_name})


if __name__ == "__main__":
    sys.exit(main())
