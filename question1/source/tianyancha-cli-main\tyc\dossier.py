"""Combined 'dossier' reports — call many endpoints and merge results.

Each dossier is resilient: missing-data or permission errors from any one
endpoint are captured and reported per-section rather than aborting the
whole report.

`--dry-run` mode records planned calls instead of executing them, so agents
can preview the cost/surface of a dossier command before committing.
"""
from __future__ import annotations

from typing import Any, Callable

from .errors import TycError
from .logger import log


# --- dry-run plumbing ---------------------------------------------------

_DRY_RUN = False
_DRY_PLAN: list[str] = []


def set_dry_run(on: bool) -> None:
    global _DRY_RUN
    _DRY_RUN = on
    _DRY_PLAN.clear()


def dry_plan() -> list[str]:
    return list(_DRY_PLAN)


def _safe(label: str, fn: Callable[[], Any]) -> dict:
    if _DRY_RUN:
        _DRY_PLAN.append(label)
        return {"ok": True, "data": None, "planned": True}
    try:
        return {"ok": True, "data": fn()}
    except TycError as e:
        log.warn(f"[{label}] {e.code}: {e}")
        return {"ok": False, "error": e.to_dict()}
    except Exception as e:
        log.warn(f"[{label}] {type(e).__name__}: {e}")
        return {"ok": False, "error": {"code": "UNKNOWN", "message": str(e)}}


def company_dossier(client, gid: str) -> dict:
    from .api import (
        company, equity, annual, judicial, ip, news, dev,
        business, similar, history, monitor,
    )

    sections: dict[str, Any] = {
        "gid": gid,
        "basic": _safe("detail", lambda: company.detail(client, gid)),
        "info": _safe("info", lambda: company.info(client, gid)),
        "base_v5": _safe("base_v5", lambda: company.base_info_v5(client, gid)),
        "snapshot": _safe("snapshot", lambda: __import__("tyc.api.search", fromlist=["company_snapshot"]).company_snapshot(client, gid)),
        "realtime": _safe("realtime", lambda: company.realtime(client, gid)),
        "shareholders": _safe("shareholders", lambda: equity.shareholders(client, gid, 1, 20)),
        "actual_controller": _safe("actual_controller", lambda: equity.actual_controller(client, gid)),
        "beneficiary": _safe("beneficiary", lambda: equity.beneficiary(client, gid, 1, 20)),
        "branches": _safe("branches", lambda: equity.branches(client, gid, 1, 20)),
        "invest": _safe("invest", lambda: equity.invest_list(client, gid, 1, 20)),
        "change_record": _safe("change_record", lambda: equity.change_record(client, gid, 1, 10)),
        "annual": _safe("annual", lambda: annual.all_reports(client, gid)),
        "judicial_analysis": _safe("judicial_analysis", lambda: judicial.case_analysis(client, gid)),
        "judicial_case_num": _safe("judicial_case_num", lambda: judicial.case_num_distribute(client, gid)),
        "judicial_case_type": _safe("judicial_case_type", lambda: judicial.case_type_distribute(client, gid)),
        "judicial_case_trends": _safe("judicial_case_trends", lambda: judicial.case_trends_distribute(client, gid)),
        "lawsuit_stat": _safe("lawsuit_stat", lambda: judicial.lawsuit_statistic(client, gid)),
        "patent_stat": _safe("patent_stat", lambda: ip.patent_stat(client, gid)),
        "trademark_stat": _safe("trademark_stat", lambda: ip.trademark_stat(client, gid)),
        "news_hot": _safe("news_hot", lambda: news.hot_news(client, gid)),
        "news_sentiment_ratio": _safe("news_sentiment_ratio", lambda: news.sentiment_ratio(client, gid)),
        "honors": _safe("honors", lambda: dev.honors(client, gid, 1, 10)),
        "financing": _safe("financing", lambda: dev.financing_history(client, gid, 1, 10)),
        "peers": _safe("peers", lambda: company.peer_analysis(client, gid)),
        "recruit_stat": _safe("recruit_stat", lambda: business.recruitment_statistics(client, gid)),
        "license": _safe("license", lambda: business.license_list(client, gid, 1, 10)),
        "bid": _safe("bid", lambda: business.bid_list(client, gid, 1, 10)),
        "monitor_state": _safe("monitor_state", lambda: monitor.focus_state(client, gid)),
    }

    # Compute a short summary.
    summary = _extract_summary(sections)
    sections["summary"] = summary
    return sections


def _extract_summary(sections: dict) -> dict:
    summary: dict[str, Any] = {}
    basic = sections.get("basic") or {}
    if basic.get("ok"):
        d = basic.get("data") or {}
        bi = (d.get("baseInfo") or {}) if isinstance(d, dict) else {}
        # appComIcV4 nests fields under baseInfo; also bi.baseInfo sometimes.
        inner = bi.get("baseInfo") or {}
        pick = lambda *keys: next((bi.get(k) or inner.get(k) for k in keys if bi.get(k) or inner.get(k)), None)
        summary["name"] = pick("name", "companyName")
        summary["legal_person"] = pick("legalPersonName", "legalPerson")
        summary["reg_capital"] = pick("regCapital")
        summary["reg_status"] = pick("regStatus")
        summary["credit_code"] = pick("creditCode")
        summary["industry"] = pick("industry", "industry2017")
        summary["phone"] = pick("phoneNumber", "phone")
        summary["tax_number"] = pick("taxNumber")
        summary["estiblish"] = pick("estiblishTime")
        summary["org_number"] = pick("orgNumber")
    lawsuit = sections.get("lawsuit_stat") or {}
    if lawsuit.get("ok"):
        d = lawsuit.get("data") or {}
        if isinstance(d, dict):
            summary["total_lawsuits"] = d.get("total") or d.get("count") or d.get("totalNum")
    patents = sections.get("patent_stat") or {}
    if patents.get("ok"):
        d = patents.get("data") or {}
        if isinstance(d, dict):
            summary["patent_total"] = d.get("total") or d.get("totalCount")
    return summary


def human_dossier(client, hgid: str, cgid: str) -> dict:
    from .api import human, news, history, group, business

    sections = {
        "hgid": hgid,
        "cgid": cgid,
        "modules": _safe("modules", lambda: human.detail_modules(client, hgid, cgid)),
        "risk_panel": _safe("risk_panel", lambda: human.risk_panel(client, hgid, cgid)),
        "employment": _safe("employment", lambda: human.employment_all(client, hgid, cgid)),
        "office_detail": _safe("office_detail", lambda: human.office_detail(client, hgid, cgid, 1, 20)),
        "partner": _safe("partner", lambda: human.partner(client, hgid, cgid, 1, 20)),
        "news": _safe("news", lambda: news.human_news(client, hgid, cgid, 1, 20)),
        "ranking": _safe("ranking", lambda: business.ranking_human(client, hgid, cgid, 1, 10)),
        "history_legal": _safe("history_legal", lambda: history.human_legal_person(client, hgid, cgid, 1, 20)),
        "history_holder": _safe("history_holder", lambda: history.human_holder(client, hgid, cgid, 1, 20)),
        "history_officer": _safe("history_officer", lambda: history.human_officer(client, hgid, cgid, 1, 20)),
        "history_positions": _safe("history_positions", lambda: history.human_all_positions(client, hgid, cgid, 1, 20)),
    }
    return sections


def risk_report(client, gid: str) -> dict:
    """Specialized risk-focused report."""
    from .api import judicial, history, business, news, equity

    sections = {
        "gid": gid,
        "case_analysis": _safe("case_analysis", lambda: judicial.case_analysis(client, gid)),
        "case_list": _safe("case_list", lambda: judicial.case_list(client, gid, 1, 20)),
        "lawsuit_stat": _safe("lawsuit_stat", lambda: judicial.lawsuit_statistic(client, gid)),
        "lawsuit": _safe("lawsuit", lambda: judicial.lawsuit_v1(client, gid, 1, 20)),
        "court_notice": _safe("court_notice", lambda: judicial.court_notice(client, gid, 1, 20)),
        "court_register": _safe("court_register", lambda: judicial.court_register(client, gid, 1, 20)),
        "court_announcement": _safe("court_announcement", lambda: judicial.court_announcement(client, gid, 1, 20)),
        "litigation_related": _safe("litigation_related", lambda: judicial.litigation_related_list(client, gid, 1, 20)),
        "executed_history": _safe("executed_history", lambda: history.executed_person(client, gid, 1, 20)),
        "case_types": _safe("case_types", lambda: judicial.case_type_distribute(client, gid)),
        "case_trends": _safe("case_trends", lambda: judicial.case_trends_distribute(client, gid)),
        "case_locations": _safe("case_locations", lambda: judicial.case_location_distribute(client, gid)),
        "case_reasons": _safe("case_reasons", lambda: judicial.case_reason_distribute(client, gid)),
        "tax_credit": _safe("tax_credit", lambda: business.tax_credit(client, gid, 1, 10)),
        "check_list": _safe("check_list", lambda: business.check_list(client, gid, 1, 10)),
        "debt_credit": _safe("debt_credit", lambda: business.debt_credit_overview(client, gid)),
        "news_sentiment": _safe("news_sentiment", lambda: news.sentiment_trend(client, gid)),
        "change_record": _safe("change_record", lambda: equity.change_record(client, gid, 1, 20)),
    }
    return sections


def run(cmd: str, args, client) -> dict:
    dry = getattr(args, "dry_run", False)
    set_dry_run(bool(dry))
    try:
        if cmd == "dossier.company":
            result = company_dossier(client, args.gid)
        elif cmd == "dossier.human":
            result = human_dossier(client, args.hgid, args.cgid)
        elif cmd == "dossier.risk":
            result = risk_report(client, args.gid)
        else:
            raise ValueError(f"unknown dossier: {cmd}")
        if dry:
            return {
                "dry_run": True,
                "command": cmd,
                "endpoints_planned": dry_plan(),
                "total_calls": len(dry_plan()),
            }
        return result
    finally:
        set_dry_run(False)
