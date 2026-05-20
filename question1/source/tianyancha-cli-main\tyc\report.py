"""Human-readable Markdown report rendering for dossier outputs.

When a dossier command is run with `--fmt md`, the CLI routes the data here
instead of the generic table dumper in output.py.
"""
from __future__ import annotations

import io
from datetime import datetime, timezone
from typing import Any


def _fmt_time(ms: Any) -> str:
    if not isinstance(ms, (int, float)):
        return str(ms or "")
    try:
        # TYC timestamps are in milliseconds since epoch (they can be 11-13 digits).
        # Anything >= 10**10 we treat as ms; smaller (≤ ~2286 in seconds) we treat as seconds.
        if ms >= 10**10:
            sec = ms / 1000
        else:
            sec = ms
        return datetime.fromtimestamp(sec, tz=timezone.utc).astimezone().strftime("%Y-%m-%d")
    except Exception:
        return str(ms)


def _get(obj: Any, *path, default=None):
    cur = obj
    for p in path:
        if isinstance(cur, dict):
            cur = cur.get(p)
        elif isinstance(cur, list) and isinstance(p, int) and p < len(cur):
            cur = cur[p]
        else:
            return default
        if cur is None:
            return default
    return cur if cur is not None else default


def _section_data(sections: dict, name: str):
    sec = sections.get(name) or {}
    if sec.get("ok"):
        return sec.get("data")
    return None


def _kv_table(rows: list[tuple[str, Any]]) -> str:
    out = io.StringIO()
    out.write("| 字段 | 值 |\n| --- | --- |\n")
    for k, v in rows:
        if v in (None, "", [], {}):
            continue
        cell = str(v).replace("\n", " ").replace("|", "\\|")
        if len(cell) > 200:
            cell = cell[:200] + "..."
        out.write(f"| {k} | {cell} |\n")
    return out.getvalue()


def _records_table(records: list[dict], columns: list[tuple[str, str]]) -> str:
    """Render a list of dicts as a markdown table.

    columns is a list of (header, dict-key or dotted-path) tuples.
    """
    if not records:
        return ""
    out = io.StringIO()
    out.write("| " + " | ".join(c[0] for c in columns) + " |\n")
    out.write("| " + " | ".join("---" for _ in columns) + " |\n")
    for r in records:
        row = []
        for _, key in columns:
            val = r
            for k in key.split("."):
                if val is None:
                    break
                if isinstance(val, dict):
                    val = val.get(k)
                elif isinstance(val, list) and k.isdigit():
                    val = val[int(k)] if int(k) < len(val) else None
                else:
                    val = None
            if val in (None, ""):
                val = ""
            cell = str(val).replace("\n", " ").replace("|", "\\|")
            if len(cell) > 120:
                cell = cell[:120] + "..."
            row.append(cell)
        out.write("| " + " | ".join(row) + " |\n")
    return out.getvalue()


def company_dossier_md(sections: dict) -> str:
    out = io.StringIO()
    summary = sections.get("summary") or {}
    gid = sections.get("gid", "")
    out.write(f"# 公司背调报告 — {summary.get('name') or gid}\n\n")
    out.write(f"> 生成时间: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}\n")
    out.write(f"> GID: `{gid}`\n\n")

    # -------- 基本信息 --------
    out.write("## 一、基本信息\n\n")
    basic = _section_data(sections, "basic") or {}
    if not isinstance(basic, dict):
        basic = {}
    bi = basic.get("baseInfo")
    if not isinstance(bi, dict):
        bi = {}
    inner = bi.get("baseInfo")
    if not isinstance(inner, dict):
        inner = {}
    def pick(*keys):
        for k in keys:
            v = bi.get(k) or inner.get(k)
            if v:
                return v
        return None
    out.write(_kv_table([
        ("公司名称", summary.get("name")),
        ("法定代表人", summary.get("legal_person")),
        ("注册资本", summary.get("reg_capital")),
        ("经营状态", summary.get("reg_status")),
        ("统一社会信用代码", summary.get("credit_code")),
        ("纳税人识别号", summary.get("tax_number")),
        ("组织机构代码", summary.get("org_number")),
        ("所属行业", summary.get("industry")),
        ("成立时间", _fmt_time(summary.get("estiblish"))),
        ("联系电话", summary.get("phone")),
        ("英文名", pick("property3")),
        ("企业类型", pick("companyShowBizTypeName", "companyOrgType")),
        ("注册地址", pick("regLocation")),
        ("经营范围", pick("businessScope")),
        ("曾用名", pick("historyNames")),
    ]))
    out.write("\n")

    # -------- 股权结构 --------
    out.write("## 二、股权结构\n\n")
    sh = _section_data(sections, "shareholders") or {}
    sh_rows = sh.get("result") or []
    if sh_rows:
        cols = [
            ("股东", "shareHolderName"),
            ("持股比例", "percent"),
            ("认缴金额", "totalCapital"),
            ("实缴金额", "totalActualCapital"),
            ("类型", "shareHolderTypeOnPage"),
            ("持股份数", "shareholdingNum"),
            ("最终受益", "finalBenefitShares"),
            ("任职", "currentPosition"),
        ]
        out.write(f"### 股东 (共 {sh.get('total') or len(sh_rows)} 个,展示 {len(sh_rows)} 个)\n\n")
        out.write(_records_table(sh_rows, cols) or "(无数据)\n")
    else:
        out.write("(无股东数据)\n")
    out.write("\n")

    ac = _section_data(sections, "actual_controller") or {}
    if ac:
        out.write("### 实际控制人\n\n")
        out.write("```json\n")
        import json
        out.write(json.dumps(ac, ensure_ascii=False, indent=2)[:1500])
        out.write("\n```\n\n")

    bene = _section_data(sections, "beneficiary") or {}
    b_rows = None
    if isinstance(bene, dict):
        b_rows = bene.get("result") or bene.get("list") or bene.get("items")
    if b_rows:
        out.write("### 最终受益人\n\n")
        cols = [
            ("姓名", "name"),
            ("持股比例", "finalBenefitShares"),
            ("路径层级", "pathLength"),
        ]
        out.write(_records_table(b_rows, cols))
        out.write("\n")

    # -------- 对外投资 & 分支 --------
    invest = _section_data(sections, "invest") or {}
    inv_rows = invest.get("result") if isinstance(invest, dict) else None
    if inv_rows:
        out.write("## 三、对外投资\n\n")
        cols = [
            ("被投资企业", "name"),
            ("持股比例", "percent"),
            ("投资金额", "amount"),
            ("企业状态", "regStatus"),
            ("法定代表人", "legalPersonName"),
        ]
        out.write(_records_table(inv_rows, cols))
        out.write("\n")

    branches = _section_data(sections, "branches") or {}
    br_rows = branches.get("result") if isinstance(branches, dict) else None
    if br_rows:
        out.write("## 四、分支机构\n\n")
        cols = [
            ("分支名称", "name"),
            ("负责人", "legalPersonName"),
            ("成立日期", "estiblishTime"),
            ("状态", "regStatus"),
            ("地区", "area"),
        ]
        out.write(_records_table(br_rows, cols))
        out.write("\n")

    # -------- 年报 --------
    annual = _section_data(sections, "annual") or {}
    ar = annual.get("annualReports") if isinstance(annual, dict) else None
    if ar:
        out.write("## 五、历年年报\n\n")
        cols = [
            ("年份", "reportYear"),
            ("员工数", "employeeSum"),
            ("注册地址", "address"),
            ("报告 ID", "reportId"),
        ]
        simplified = []
        for r in ar:
            bi2 = r.get("baseInfo") or {}
            simplified.append({
                "reportYear": bi2.get("reportYear") or r.get("reportYear"),
                "employeeSum": bi2.get("employeeSum"),
                "address": bi2.get("address"),
                "reportId": r.get("reportId"),
            })
        out.write(_records_table(simplified, cols))
        out.write("\n")

    # -------- 司法风险 --------
    lstat = _section_data(sections, "lawsuit_stat") or {}
    case_num_data = _section_data(sections, "judicial_case_num") or {}
    case_type = _section_data(sections, "judicial_case_type") or {}
    ct_data = _get(case_type, "statisticGraphData") or []
    j_rows = [
        ("诉讼总数", lstat.get("total") if isinstance(lstat, dict) else None),
        ("作为原告次数", _get(lstat, "plaintiffCount")),
        ("作为被告次数", _get(lstat, "defendantCount")),
    ]
    j_rows = [(k, v) for k, v in j_rows if v not in (None, "")]
    if j_rows or ct_data:
        out.write("## 六、司法风险\n\n")
        if j_rows:
            out.write(_kv_table(j_rows))
        if ct_data:
            out.write("\n### 案件类型分布\n\n")
            cols = [("类型", "desc"), ("数量", "num"), ("占比", "percent")]
            out.write(_records_table(ct_data, cols))
        out.write("\n")
    else:
        out.write("## 六、司法风险\n\n> (无可见诉讼数据,或需要 VIP 权限查看)\n\n")

    # -------- 知识产权 --------
    out.write("## 七、知识产权\n\n")
    pstat = _section_data(sections, "patent_stat") or {}
    tstat = _section_data(sections, "trademark_stat") or {}
    p_types = _get(pstat, "typeGraph", "statisticGraphData") or []
    t_types = _get(tstat, "statusGraph", "statisticGraphData") or []
    if p_types:
        out.write("### 专利分布 (按类型)\n\n")
        out.write(_records_table(p_types, [("类型", "desc"), ("数量", "num"), ("占比", "percent")]))
    if t_types:
        out.write("\n### 商标分布 (按状态)\n\n")
        out.write(_records_table(t_types, [("状态", "desc"), ("数量", "num"), ("占比", "percent")]))
    out.write("\n")

    # -------- 舆情 --------
    out.write("## 八、舆情\n\n")
    hot = _section_data(sections, "news_hot") or {}
    news_items = _get(hot, "items") or []
    if news_items:
        out.write("### 热点新闻\n\n")
        cols = [
            ("标题", "title"),
            ("时间", "rtm"),
        ]
        # convert ms timestamps
        simplified = [{"title": n.get("title"), "rtm": _fmt_time(n.get("rtm"))} for n in news_items[:10]]
        out.write(_records_table(simplified, cols))
    out.write("\n")

    # -------- 融资 & 荣誉 --------
    fin = _section_data(sections, "financing") or {}
    fin_rows = _get(fin, "page", "rows") or []
    if fin_rows:
        out.write("## 九、融资历史\n\n")
        cols = [
            ("轮次", "round"),
            ("金额", "money"),
            ("日期", "pubTime"),
            ("投资方", "tzrNames"),
        ]
        simplified = []
        for r in fin_rows:
            tzr = [t.get("name") for t in (r.get("tzrList") or [])]
            simplified.append({
                "round": r.get("round"),
                "money": r.get("money"),
                "pubTime": _fmt_time(r.get("pubTime")),
                "tzrNames": "、".join(tzr) if tzr else "",
            })
        out.write(_records_table(simplified, cols))
        out.write("\n")

    honors = _section_data(sections, "honors") or {}
    honor_items = honors.get("items") if isinstance(honors, dict) else None
    if honor_items:
        out.write("## 十、荣誉资质\n\n")
        cols = [("荣誉名称", "title"), ("年份", "publishYear"), ("类型", "kind")]
        out.write(_records_table(honor_items, cols))
        out.write("\n")

    # -------- 经营状态 --------
    license_ = _section_data(sections, "license") or {}
    lc_rows = license_.get("list") if isinstance(license_, dict) else None
    if lc_rows:
        out.write("## 十一、许可证 / 资质\n\n")
        cols = [
            ("名称", "licenceContent"),
            ("许可内容", "licenceName"),
            ("许可编号", "licenceNumber"),
            ("有效期", "fromDate"),
            ("到期", "endDate"),
            ("发证机关", "licenceDepartment"),
        ]
        out.write(_records_table(lc_rows[:10], cols))
        out.write("\n")

    bid = _section_data(sections, "bid") or {}
    bid_rows = bid.get("list") if isinstance(bid, dict) else None
    if bid_rows:
        out.write("## 十二、招投标\n\n")
        cols = [("标题", "title"), ("发布时间", "issueTime"), ("地区", "province")]
        out.write(_records_table(bid_rows[:10], cols))
        out.write("\n")

    # -------- 失败的 sections（提示用户可能需要 VIP） --------
    failed = [k for k, v in sections.items() if isinstance(v, dict) and v.get("ok") is False]
    if failed:
        out.write("\n---\n\n")
        out.write("> ⚠️ 以下数据未获取到(可能需要 VIP 权限或无数据): ")
        out.write(", ".join(failed))
        out.write("\n")

    return out.getvalue()


def human_dossier_md(sections: dict) -> str:
    out = io.StringIO()
    hgid = sections.get("hgid", "")
    cgid = sections.get("cgid", "")
    out.write(f"# 个人背调报告 — {hgid}\n\n")
    out.write(f"> GID: `{hgid}` @ 关联公司 `{cgid}`\n")
    out.write(f"> 生成时间: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}\n\n")

    modules = _section_data(sections, "modules") or {}
    name = None
    if isinstance(modules, dict):
        name = modules.get("name") or modules.get("humanName")
    if name:
        out.write(f"## 姓名: {name}\n\n")

    risk = _section_data(sections, "risk_panel") or {}
    if isinstance(risk, dict) and risk:
        out.write("## 风险面板\n\n")
        rows = []
        for k, v in risk.items():
            if isinstance(v, (str, int, float)):
                rows.append((k, v))
        out.write(_kv_table(rows))
        out.write("\n")

    emp = _section_data(sections, "employment") or {}
    if isinstance(emp, dict):
        positions = emp.get("list") or emp.get("positionList") or emp.get("items")
        if positions:
            out.write("## 全部任职\n\n")
            cols = [
                ("公司", "companyName"),
                ("职位", "typeJoin"),
                ("状态", "regStatus"),
            ]
            out.write(_records_table(positions[:30], cols))
            out.write("\n")

    partner = _section_data(sections, "partner") or {}
    p_rows = partner.get("list") if isinstance(partner, dict) else None
    if p_rows:
        out.write("## 合作伙伴\n\n")
        cols = [("姓名", "name"), ("合作项目", "num")]
        out.write(_records_table(p_rows[:20], cols))
        out.write("\n")

    news = _section_data(sections, "news") or {}
    n_rows = news.get("items") if isinstance(news, dict) else None
    if n_rows:
        out.write("## 相关新闻\n\n")
        cols = [("标题", "title"), ("情感", "sentiment"), ("时间", "rtm")]
        simplified = [{"title": n.get("title"), "sentiment": n.get("sentiment"), "rtm": _fmt_time(n.get("rtm"))} for n in n_rows[:10]]
        out.write(_records_table(simplified, cols))
        out.write("\n")

    return out.getvalue()


def risk_report_md(sections: dict) -> str:
    out = io.StringIO()
    gid = sections.get("gid", "")
    out.write(f"# 风险专项报告 — GID {gid}\n\n")
    out.write(f"> 生成时间: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}\n\n")

    ls = _section_data(sections, "lawsuit_stat") or {}
    if isinstance(ls, dict) and any(ls.get(k) for k in ("total", "plaintiffCount", "defendantCount")):
        out.write("## 诉讼统计\n\n")
        out.write(_kv_table([
            ("诉讼总数", ls.get("total")),
            ("原告次数", ls.get("plaintiffCount")),
            ("被告次数", ls.get("defendantCount")),
        ]))
        out.write("\n")

    ct = _section_data(sections, "case_types") or {}
    data = _get(ct, "statisticGraphData") or []
    if data:
        out.write("## 案件类型\n\n")
        out.write(_records_table(data, [("类型", "desc"), ("数量", "num"), ("占比", "percent")]))
        out.write("\n")

    cr = _section_data(sections, "case_reasons") or {}
    data = _get(cr, "statisticGraphData") or []
    if data:
        out.write("## 案由分布\n\n")
        out.write(_records_table(data, [("案由", "desc"), ("数量", "num"), ("占比", "percent")]))
        out.write("\n")

    cl = _section_data(sections, "case_locations") or {}
    data = _get(cl, "statisticGraphData") or []
    if data:
        out.write("## 地域分布\n\n")
        out.write(_records_table(data, [("地区", "desc"), ("数量", "num"), ("占比", "percent")]))
        out.write("\n")

    trends = _section_data(sections, "case_trends") or {}
    data = _get(trends, "statisticGraphData") or []
    if data:
        out.write("## 年度趋势\n\n")
        out.write(_records_table(data, [("年份", "desc"), ("数量", "num")]))
        out.write("\n")

    cl_data = _section_data(sections, "case_list") or {}
    case_rows = None
    if isinstance(cl_data, dict):
        case_rows = cl_data.get("items") or cl_data.get("list")
    if case_rows:
        out.write("## 案件列表 (最近 20 条)\n\n")
        cols = [
            ("案由", "caseReason"),
            ("案件标题", "caseTitle"),
            ("类型", "caseType"),
            ("审判程序", "trialProcedure"),
            ("开庭时间", "trialTime"),
            ("已结案", "isCaseClosed"),
        ]
        out.write(_records_table(case_rows[:20], cols))
        out.write("\n")

    executed = _section_data(sections, "executed_history") or {}
    if isinstance(executed, dict):
        e_rows = executed.get("items") or executed.get("list") or []
        if e_rows:
            out.write("## 历史被执行人\n\n")
            cols = [("案号", "caseCode"), ("法院", "court"), ("执行标的", "execMoney"), ("日期", "caseCreateTime")]
            out.write(_records_table(e_rows[:20], cols))
            out.write("\n")

    tc = _section_data(sections, "tax_credit") or {}
    tc_items = None
    if isinstance(tc, dict):
        tc_items = tc.get("items")
    if tc_items:
        out.write("## 税务评级\n\n")
        cols = [
            ("年度", "year"),
            ("评级", "grade"),
            ("税局", "evalDepartment"),
            ("类型", "type"),
        ]
        out.write(_records_table(tc_items, cols))
        out.write("\n")

    change = _section_data(sections, "change_record") or {}
    c_rows = change.get("items") or change.get("list") if isinstance(change, dict) else None
    if c_rows:
        out.write("## 工商变更 (最近 20 条)\n\n")
        cols = [("变更事项", "changeItem"), ("变更日期", "changeTime"), ("变更前", "contentBefore"), ("变更后", "contentAfter")]
        out.write(_records_table(c_rows[:20], cols))
        out.write("\n")

    return out.getvalue()


def render(cmd: str, data: dict) -> str:
    if cmd == "dossier.company":
        return company_dossier_md(data)
    if cmd == "dossier.human":
        return human_dossier_md(data)
    if cmd == "dossier.risk":
        return risk_report_md(data)
    return ""
