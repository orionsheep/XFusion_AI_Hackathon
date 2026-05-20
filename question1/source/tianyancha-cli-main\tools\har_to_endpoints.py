#!/usr/bin/env python3
"""HAR -> endpoints.json / API.md generator.

Parses a Tianyancha HAR capture, dedupes API calls, and produces:
- tyc/data/endpoints.json: structured endpoint DB used by the CLI
- docs/API.md: human-readable API reference

Also scans captured JS/HTML responses for extra API paths the user
didn't hit during the recorded session.
"""
from __future__ import annotations

import json
import re
import sys
from collections import defaultdict
from pathlib import Path
from urllib.parse import urlparse


API_HOSTS = {
    "capi.tianyancha.com",
    "napi-huawei.tianyancha.com",
    "cloud-gateway.tianyancha.com",
    "soptotp.tianyancha.com",
    "nianbao.tianyancha.com",
}
STATIC_EXT = re.compile(r"\.(png|jpg|jpeg|gif|css|woff2?|ico|svg|webp|ttf|mp4|map)(\?|$)", re.I)


def load_har(har_path: Path) -> dict:
    with har_path.open("r") as f:
        return json.load(f)


def categorize(path: str) -> str:
    p = path.lower()
    if "/tyc-user/" in p or "/appuser/" in p or "/getUserInfo" in path or "/getUserStates" in path or "/scanLogin" in path or "/cacheToken" in path:
        return "auth"
    if "/cloud-tempest/search" in p or "/suggest" in p or "/search" in p:
        return "search"
    if "/judicial" in p or "/lawsuit" in p or "/court" in p or "/executed" in p or "/litigation" in p:
        return "judicial"
    if "/history" in p:
        return "history"
    if "/intellectual-property" in p or "/patent" in p or "/trademark" in p or "/icp" in p or "/copyright" in p:
        return "ip"
    if "/listed" in p or "aShareBaseInfo" in path or "bonusInfo" in path or "coreTheme" in path or "equityChange" in path or "getCorp" in path:
        return "listed"
    if "financial" in p:
        return "finance"
    if "/annual" in p or "/claim/year" in p:
        return "annual"
    if "/business-state/" in p or "/license" in p or "/recruit" in p or "/weibo" in p or "/wechat" in p or "/bid" in p or "/tax" in p or "/certificate" in p or "/land" in p or "/import" in p or "/export" in p or "/standard" in p or "/ranking" in p or "/supply" in p or "/client" in p:
        return "business"
    if "/company-development/" in p or "/financinghistorylist" in path or "/teammemberlist" in path or "/jingpinlist" in path or "/honor" in p or "/science" in p:
        return "dev"
    if "/yq-news" in p or "/news" in p or "/sentiment" in p:
        return "news"
    if "/human" in p and "humanOfficeDetail" in path or "/tyc-human-query/" in p or "/humanGroup" in p or "/tyc-enterprise-human-agg" in p or "/humanRiskPanel" in p:
        return "human"
    if "/humanGroup" in p or "/tyc-enterprise-layout/web/human" in p:
        return "group"
    if "/similar" in p or "/samePhone" in p or "/search-seo/" in p or "/peer" in p:
        return "similar"
    if "/monitor" in p or "/focus" in p:
        return "monitor"
    if "/third-party/" in p or "/batch" in p or "/matchBy" in p or "/matchResult" in p:
        return "batch"
    if "/equity-provider/" in p or "/shareholder" in p or "/actual/controller" in p or "/branchList" in p or "/investList" in p or "/control/company" in p or "/stockChangeInfo" in p or "/reg/capital" in p:
        return "equity"
    if "/company" in p or "/appComIcV4" in path or "/baseinfoV5" in path or "/snapshot" in p or "/newdim/" in p:
        return "company"
    if "/abtest/" in p or "/apollo/config" in p or "/getSysConfig" in p or "/service-auth" in p or "/myReport" in p or "/layout/vipStatus" in p or "/tyc-enterprise-dimview" in p:
        return "meta"
    return "misc"


def make_id(method: str, host: str, path: str) -> str:
    # path segment to snake ID
    seg = path.strip("/").replace("/", ".").replace("-", "_")
    # Collapse long ids, version numbers, and keep it short
    parts = seg.split(".")
    simplified = []
    for part in parts:
        if re.fullmatch(r"\d+", part):
            continue  # skip raw numeric IDs
        simplified.append(part)
    sid = ".".join(simplified[-4:]) if len(simplified) > 4 else ".".join(simplified)
    return f"{method.lower()}.{sid}"


def _param_type(val) -> str:
    if isinstance(val, bool):
        return "boolean"
    if isinstance(val, int):
        return "integer"
    if isinstance(val, float):
        return "number"
    if isinstance(val, list):
        return "array"
    if isinstance(val, dict):
        return "object"
    return "string"


def extract_params_from_post(post_text: str) -> dict:
    if not post_text:
        return {}
    try:
        data = json.loads(post_text)
    except Exception:
        return {"__raw__": {"type": "string", "sample": post_text[:200]}}
    if not isinstance(data, dict):
        return {"__body__": {"type": _param_type(data), "sample": str(data)[:200]}}
    return {k: {"type": _param_type(v), "sample": v} for k, v in data.items()}


def extract_params_from_query(query: list) -> dict:
    out = {}
    for q in query:
        name = q.get("name", "")
        val = q.get("value", "")
        if name == "_":  # cachebuster
            continue
        out[name] = {"type": "string", "sample": val}
    return out


def collect_endpoints(har: dict) -> dict:
    entries = har.get("log", {}).get("entries", [])
    # key = (method, host, path) -> dict
    registry = {}
    for e in entries:
        req = e.get("request", {})
        url = req.get("url", "")
        method = req.get("method", "")
        parsed = urlparse(url)
        host = parsed.netloc
        path = parsed.path
        if host not in API_HOSTS:
            continue
        if method == "OPTIONS":
            continue
        if STATIC_EXT.search(url):
            continue
        if host == "nianbao.tianyancha.com" and not path.startswith("/"):
            continue

        key = (method, host, path)
        params_query = extract_params_from_query(req.get("queryString", []))
        post_text = (req.get("postData") or {}).get("text", "") or ""
        params_body = extract_params_from_post(post_text)
        resp = e.get("response", {})
        body = (resp.get("content") or {}).get("text") or ""
        resp_sample = body[:4000] if body else ""

        if key not in registry:
            registry[key] = {
                "id": make_id(method, host, path),
                "method": method,
                "host": host,
                "path": path,
                "category": categorize(path),
                "params_query": params_query,
                "params_body": params_body,
                "call_count": 1,
                "status_codes": [resp.get("status")],
                "response_sample": resp_sample,
                "post_examples": [post_text] if post_text else [],
                "description": "",
            }
        else:
            r = registry[key]
            r["call_count"] += 1
            for k, v in params_query.items():
                r["params_query"].setdefault(k, v)
            for k, v in params_body.items():
                r["params_body"].setdefault(k, v)
            if resp.get("status") not in r["status_codes"]:
                r["status_codes"].append(resp.get("status"))
            if resp_sample and not r["response_sample"]:
                r["response_sample"] = resp_sample
            if post_text and post_text not in r["post_examples"] and len(r["post_examples"]) < 3:
                r["post_examples"].append(post_text)

    return registry


# Hardcoded human-readable descriptions for the most important endpoints.
# (Filled in per best-guess from URL + known TYC conventions; the tool can still
# call every endpoint in the registry even without a description.)
DESCRIPTIONS = {
    # auth / user
    "/next/web/getUserInfo": "获取当前登录用户信息 (昵称、头像、会员等级等)",
    "/next/web/getUserStates": "获取用户登录状态 (isLogin / isVip / isRed)",
    "/tyc-user/personal/center/base/query": "个人中心-账户基本信息",
    "/tyc-user/personal/center/rightsType": "会员权益类型",
    "/services/v3/appuser/getSysConfig": "系统配置 (前端动态 flag)",
    "/services/v3/user/cacheToken": "缓存 token 检查",
    "/services/v3/user/scanLogin": "扫码登录状态查询",
    "/next/web/cdloginv2_validatev2": "密码登录校验 (V2,含 geetest 参数)",
    # search
    "/cloud-tempest/search/suggest/company/main": "公司搜索联想词",
    "/cloud-tempest/company/search/filter/show": "搜索页筛选器可选项",
    "/cloud-tempest/company/search/user/filter/list": "用户自定义筛选",
    "/cloud-tempest/company/list/settings/get": "列表显示设置",
    # company base
    "/services/v3/t/details/appComIcV4/{gid}": "公司详情主接口 (工商基础信息)",
    "/services/v3/t/common/baseinfoV5/{gid}.json": "公司详情 V5 基础信息",
    "/services/v3/realtime/updatetime/{gid}.json": "实时更新时间戳",
    "/cloud-newdim/company/info": "新版公司基本信息",
    "/cloud-tempest/services/v3/ar/company/snapshot": "公司快照",
    "/cloud-company-background/assetTrans/showImportantInfo": "重要信息展示权限",
    "/cloud-company-background/company/financialClues/overview": "财务线索概览",
    "/cloud-company-background/company/peer/analysis": "同行对比分析",
    # equity
    "/cloud-equity-provider/v4/hold/final/beneficiary/list": "最终受益人",
    "/cloud-company-background/company/actual/controller/list": "实际控制人",
    "/cloud-company-background/company/control/company/list": "控制的企业",
    "/cloud-company-background/company/investListV2": "对外投资 V2",
    "/cloud-company-background/companyV2/dim/holder/latest/announcement": "最新股东公告 / 股东列表",
    "/cloud-company-background/company/branchList": "分支机构列表",
    "/cloud-company-background/company/shareholderContributionList": "股东出资信息",
    "/cloud-company-background/company/stockChangeInfo": "股权变更",
    "/cloud-other-information/companyinfo/reg/capital/graph": "注册资本关系图",
    "/cloud-company-background/company/change/record": "工商变更记录",
    # annual
    "/cloud-company-background/company/annual/report/all": "年报列表 (所有年份摘要)",
    "/cloud-company-background/company/annual/report/detail": "指定年报详情",
    "/cloud-company-background/company/annualReportList": "年报简列",
    "/services/v3/claim/year/check/company": "认领年报检查",
    # judicial
    "/cloud-judicial-risk/judicialCase/list/v2": "司法案件列表 V2",
    "/cloud-judicial-risk/judicialCase/analysisInfo/v2": "司法案件统计摘要",
    "/cloud-judicial-risk/judicialCase/caseNum/distribute/v2": "案件数量分布",
    "/cloud-judicial-risk/judicialCase/caseAmount/distribute/v2": "案件金额分布",
    "/cloud-judicial-risk/judicialCase/caseTrends/distribute/v2": "案件趋势分布 (按年)",
    "/cloud-judicial-risk/judicialCase/identity/distribute/v2": "当事人身份分布",
    "/cloud-judicial-risk/judicialCase/caseType/distribute/v2": "案件类型分布",
    "/cloud-judicial-risk/judicialCase/caseReason/distribute/v2": "案由分布",
    "/cloud-judicial-risk/judicialCase/caseLocation/distribute/v2": "地区分布",
    "/cloud-judicial-risk/judicialCase/entityinfo": "案件实体信息",
    "/cloud-judicial-risk/litigationRelated/list/v2": "相关诉讼列表",
    "/cloud-judicial-risk/litigationRelated/identity/distribute/v2": "相关诉讼身份分布",
    "/cloud-judicial-risk/litigationRelated/subjectType/distribute/v2": "相关诉讼主体类型分布",
    "/cloud-judicial-risk/litigationRelated/caseReason/distribute/v2": "相关诉讼案由分布",
    "/cloud-judicial-risk/risk/courtNotice": "法院公告",
    "/cloud-judicial-risk/risk/getCourtRegister": "立案信息",
    "/cloud-judicial-risk/risk/lawsuitV1": "诉讼列表 V1",
    "/cloud-judicial-risk/company/courtAnnouncement": "开庭公告",
    "/cloud-judicial-risk/judicial/lawsuit/statistic": "诉讼统计",
    # history
    "/cloud-history-information/historyCompanyBackground/industrialCommercialInformationV2": "历史工商信息",
    "/cloud-history-information/historyCompanyBackground/officerForWeb": "历史主要人员",
    "/cloud-history-information/historyCompanyBackground/staffMirror/list": "历史员工镜像",
    "/cloud-history-information/historyCompanyBackground/web/shareHolderMirror/list": "历史股东镜像",
    "/cloud-history-information/historyCompanyBackground/foreignInvestment/v3": "历史对外投资",
    "/cloud-history-information/historyJudicialRisk/lawsuitWithLabelV1": "历史带标签诉讼",
    "/cloud-history-information/historyJudicialRisk/hearingAnnouncement": "历史开庭公告",
    "/cloud-history-information/historyJudicialRisk/executedPerson": "历史被执行人",
    "/cloud-history-information/judicialRisk/courtRegisters": "历史立案登记",
    "/cloud-history-information/historyHumanJudicialRisk/legalPerson": "历史法定代表人",
    "/cloud-history-information/historyHumanJudicialRisk/holder": "历史股东身份",
    "/cloud-history-information/historyHumanJudicialRisk/officer": "历史主要人员身份",
    "/cloud-history-information/historyHumanJudicialRisk/allHistoryPositions": "所有历史任职",
    # ip
    "/cloud-intellectual-property/patent/patentListV7": "专利列表 V7",
    "/cloud-intellectual-property/patent/statistics": "专利统计",
    "/cloud-intellectual-property/trademark/statistics": "商标统计",
    "/cloud-intellectual-property/intellectualProperty/trademarkList": "商标列表",
    "/cloud-intellectual-property/trademark/document/list": "商标文档列表",
    "/cloud-intellectual-property/intellectualProperty/softwareCopyrightListV2": "软件著作权 V2",
    "/cloud-intellectual-property/intellectualProperty/worksCopyrightListNew": "作品著作权",
    "/cloud-intellectual-property/intellectualProperty/icpRecordList": "ICP 备案",
    # listed
    "/cloud-listed-company/listed/aShareBaseInfo.json": "A 股基础信息",
    "/cloud-listed-company/listed/stock/basicInfo": "股票基本信息",
    "/cloud-listed-company/listed/stock/trendDaily": "股票日线趋势",
    "/cloud-listed-company/listed/getSecBasicInfo": "证券基本信息",
    "/cloud-listed-company/listed/getCorpBasicInfo": "公司基本信息",
    "/cloud-listed-company/listed/getCorpContactInfo.json": "公司联系方式",
    "/cloud-listed-company/listed/getCorpMainIndex.json": "公司主要指标",
    "/cloud-listed-company/listed/topTenHolder": "十大股东",
    "/cloud-listed-company/listed/holdingCompany.json": "控股参股公司",
    "/cloud-listed-company/listed/bonusInfo.json": "分红送股信息",
    "/cloud-listed-company/listed/coreTheme.json": "核心题材",
    "/cloud-listed-company/listed/equityChange.json": "股本结构变动",
    "/cloud-listed-company/listed/issueRelated.json": "发行相关",
    "/cloud-listed-company/listed/shareStructure.json": "股本结构",
    "/cloud-listed-company/listed/seniorStatistic": "高管统计",
    "/cloud-listed-company/listed/seniorExecutiveV2": "高管 V2",
    "/cloud-listed-company/listed/noRepeatSeniorExecutive": "高管 (去重)",
    "/cloud-listed-company/listed/announcementList": "公告列表",
    "/cloud-listed-company/listed/announcementStatistic": "公告统计",
    "/cloud-listed-company/listed/getProspectusList.json": "招股书列表",
    "/cloud-listed-company/listed/getCorpGuarantees.json": "公司担保",
    "/cloud-listed-company/listed/getCorpIllegals.json": "公司违规",
    "/cloud-newdim/listedCompany/financial/listV2": "财务报表 V2",
    # finance
    "/cloud-company-background/company/financialAnalysis.json": "财务分析",
    # business
    "/cloud-business-state/license/licenseList": "资质许可列表",
    "/cloud-business-state/license/historyLicenseList": "历史许可",
    "/cloud-business-state/recruitment/list": "招聘列表",
    "/cloud-business-state/recruitment/statistics": "招聘统计",
    "/cloud-business-state/weibo/list": "微博账号",
    "/cloud-business-state/wechat/list": "微信公众号",
    "/cloud-business-state/bid/company/announce/list": "招投标公告",
    "/cloud-business-state/check/list": "抽查检查",
    "/cloud-business-state/check/productQualitySupervision/list": "产品质量抽查",
    "/cloud-business-state/check/certificationSupervision/list": "资质认证抽查",
    "/cloud-business-state/doublecheck/list/web": "双随机一公开",
    "/cloud-business-state/v3/ar/taxcred": "税务评级",
    "/cloud-business-state/common/taxpayer/list": "一般纳税人",
    "/cloud-business-state/company/certificate/list": "资质证书列表",
    "/cloud-business-state/company/certificate/detail/list": "资质证书详情",
    "/cloud-business-state/company/certificate/chart/analysis": "资质证书统计",
    "/cloud-business-state/company/certificate/menu/list": "资质证书分类菜单",
    "/cloud-business-state/company/getLandPublicitys": "土地公示",
    "/cloud-business-state/v3/e/comPurchaseLand/purchaseLandV2": "购地信息",
    "/cloud-business-state/import/export/credit/info": "进出口信用",
    "/cloud-business-state/standard/list": "标准列表",
    "/cloud-business-state/rankingList/list": "排行榜",
    "/cloud-business-state/rankingList/human/list": "个人排行",
    "/cloud-business-state/announcement/announcementReport": "公告报告",
    "/cloud-business-state/supply/summaryList": "供应商",
    "/cloud-business-state/client/summaryList": "客户列表",
    "/cloud-operating-risk/debtAndCredit/countOverview": "债权债务概览",
    "/cloud-operating-risk/services/v3/expanse/certificateDetail": "资质证书详情 (运营风险)",
    "/cloud-operating-risk/operating/stockPledge/detailList.json": "股权出质详情",
    "/cloud-operating-risk/operating/stockPledge/ratio.json": "股权出质占比",
    "/cloud-operating-risk/operating/stockPledge/shareholderList.json": "出质股东列表",
    "/cloud-operating-risk/operating/stockPledge/stockDetailList.json": "股权出质明细",
    "/cloud-operating-risk/operating/stockPledge/trend.json": "股权出质趋势",
    # dev
    "/cloud-company-development/company/development/financinghistorylist": "融资历史",
    "/cloud-company-development/company/development/teammemberlist": "核心团队",
    "/cloud-company-development/company/development/jingpinlist": "竞品",
    "/cloud-company-development/company/development/investorgs": "投资机构",
    "/cloud-company-development/company/development/enterprisebusinesslist": "主营业务",
    "/cloud-company-development/scienceTechnology/detail": "科技创新详情",
    "/cloud-company-development/company/honor/list": "荣誉资质",
    # news
    "/cloud-yq-news/company/detail/publicmsg/news/webSimple/v2": "公司舆情",
    "/cloud-yq-news/company/detail/publicmsg/news/hot": "公司热点新闻",
    "/cloud-yq-news/company/detail/publicmsg/news/sentiment/ratio": "情感比例",
    "/cloud-yq-news/company/detail/publicmsg/news/sentiment/trend": "情感趋势",
    "/cloud-yq-news/company/detail/publicmsg/news/related/top/companies": "关联公司 Top",
    "/cloud-yq-news/human/news/list/v2": "个人舆情",
    # human
    "/cloud-facade/human/detail/modules": "个人详情模块配置",
    "/cloud-other-information/risk/humanRiskPanel": "个人风险面板",
    "/cloud-other-information/services/v3/human/partner/page": "合作伙伴",
    "/tyc-enterprise-human-agg/humanOfficeDetail": "个人任职详情",
    "/tyc-enterprise-layout/web/human/analysis/config": "个人分析布局配置",
    "/tyc-human-query/employment/all": "全部任职",
    # group
    "/cloud-company-group/humanGroup/groupList": "个人控制的企业集团列表",
    "/cloud-company-group/humanGroup/tagList/v2": "集团标签",
    # similar
    "/cloud-other-information/search/web/samePhoneCompany": "同电话公司",
    "/cloud-other-information/search/web/similarCompany": "相似公司",
    "/cloud-search-seo/company/home/same/industry": "同行业推荐",
    "/cloud-search-seo/company/home/same/city": "同城推荐",
    "/cloud-search-seo/company/home/related": "关联推荐",
    "/cloud-search-seo/company/home/new": "新公司",
    "/cloud-search-seo/company/home/hot/": "热门推荐",
    # monitor
    "/cloud-monitor-provider/focus/state/": "关注状态",
    "/cloud-monitor-provider/v4/monitor/checkMonitor.json": "监控状态 V4",
    "/cloud-monitor-provider/v4/monitor/checkMonitorNew.json": "监控状态 V4 New",
    "/cloud-monitor-provider/userCenter/getVisitorsChartWeek.json": "访客图",
    "/tyc-enterprise-monitor/monitor/brief/dynamic/list": "监控动态摘要",
    "/tyc-enterprise-monitor/monitor/dynamicList": "监控动态列表",
    "/tyc-enterprise-monitor/monitor/exist/new": "是否有新监控",
    "/tyc-enterprise-monitor/monitor/report/homePop": "监控首页弹窗",
    "/cloud-other-information/companyinfo/companyPhoneList": "公司电话列表",
    # batch
    "/cloud-third-party/api/v4/batch/search/import/recordList": "批量查导入历史",
    "/cloud-third-party/api/v4/batch/search/import/recordDetail": "批量查导入详情",
    "/cloud-third-party/api/v4/batch/search/company/state": "批量查状态",
    "/cloud-third-party/api/v4/batch/search/company/example": "批量查示例",
    "/cloud-third-party/api/v4/batch/search/company/excel/list": "Excel 结果列表",
    "/cloud-third-party/api/v5/batch/company/matchByFreeText": "自由文本批量匹配",
    "/cloud-third-party/api/v5/batch/company/matchResultImport": "匹配结果入库",
    "/cloud-third-party/api/v5/batch/search/company/dimInfo": "批量查可选维度",
    "/cloud-third-party/api/v5/batch/search/company/exportFields": "批量查导出字段",
    # enterprise graph / risk
    "/tyc-enterprise-graph/ei/get/suspected/list": "疑似关联列表",
    "/services/v3/structure/haveEquityPermission.json": "股权结构权限",
    "/tyc-risk/services/v3/risk/havePermission": "风险权限",
    "/cloud-facade/company/atlas/list": "公司图谱列表",
    # op
    "/op-content-platform/companyBlogroll/query": "公司友链",
    "/op-content-platform/resource/display/component/query": "资源展示组件",
    "/op-content-platform/news/flash/list": "快讯",
    "/overlapping-abtest-traffic/abtest/experiment": "ABTest 实验",
    # trade center
    "/tyc-trade-center/trade/init": "交易中心初始化",
    "/tyc-export/export/user/rights": "导出权限",
    # navigation / layout
    "/next/web/apollo/config": "Apollo 动态配置",
    "/next/web/home/vajialist": "首页导航",
    "/next/web/seo/seoCompanyRecommend": "SEO 推荐公司",
    "/next/web/seo/seoConfig": "SEO 配置",
    "/next/web/seo/tdkConfig": "TDK 配置",
    "/services/v3/expanse/pv/company": "公司 PV",
    "/cloud-data-stream/top/tooltip/get/message": "顶部提示",
    "/cloud-discuss/discuss/v1/redPoint": "讨论红点",
    "/cloud-c-report/myReport/upgrade/redDot": "报告升级红点",
    "/cloud-app-management/service/layout/vipStatus": "VIP 状态",
    "/cloud-app-management/resource/config/web/getByUser": "用户资源配置",
    "/cloud-newdim/company/banner.json": "公司 banner",
    "/cloud-third-party/v4/getlinks.json": "友链 V4",
    "/cloud-other-information/companyinfo/myPage/focusList/v3": "我的关注列表",
    "/cloud-other-information/guide/shuffling": "引导轮播",
    "/cloud-company-background/company/dim/staff/announcement": "员工公告",
    "/cloud-company-background/company/invest/percent/select": "投资比例筛选",
    "/services/f/getTagList.json": "标签列表",
    "/service-auth/service/global/auth": "全局权限",
    "/tyc-enterprise-dimview/company/dimension/count/logEvent": "维度计数埋点",
}


def best_description(path: str) -> str:
    if path in DESCRIPTIONS:
        return DESCRIPTIONS[path]
    # Try parametric
    if re.search(r"/\d+$", path):
        p = re.sub(r"/\d+$", "/{gid}", path)
        if p in DESCRIPTIONS:
            return DESCRIPTIONS[p]
    if re.search(r"/\d+\.json$", path):
        p = re.sub(r"/\d+\.json$", "/{gid}.json", path)
        if p in DESCRIPTIONS:
            return DESCRIPTIONS[p]
    return ""


def finalize(registry: dict) -> list:
    out = []
    for (method, host, path), r in registry.items():
        r["description"] = best_description(path)
        # Clean up param sample if too big
        for section in ("params_query", "params_body"):
            for k, v in list(r[section].items()):
                sample = v.get("sample")
                if isinstance(sample, (dict, list)):
                    v["sample"] = json.dumps(sample, ensure_ascii=False)[:200]
                elif isinstance(sample, str) and len(sample) > 200:
                    v["sample"] = sample[:200]
        out.append(r)
    out.sort(key=lambda x: (x["category"], x["path"]))
    return out


def gen_markdown(endpoints: list) -> str:
    lines = ["# 天眼查 API 文档\n",
             "> 逆向自浏览器实际会话的 HAR 抓包(2026-04-23)。",
             f"> 共 {len(endpoints)} 个独立接口,分 {len(set(e['category'] for e in endpoints))} 类。\n",
             "## 鉴权",
             "",
             "所有需要登录的接口都必须携带以下请求头:",
             "",
             "| Header | 说明 | 示例 |",
             "| --- | --- | --- |",
             "| `X-AUTH-TOKEN` | JWT 令牌。`sub` 字段为手机号,`exp` 字段为过期时间 | `eyJhbGciOi...` |",
             "| `X-TYCID` | 设备 UUID(32 位 hex)| `xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx` |",
             "| `version` | 固定值 `TYC-Web` | `TYC-Web` |",
             "| `Origin` | `https://www.tianyancha.com` | |",
             "| `Referer` | `https://www.tianyancha.com/` | |",
             "",
             "### 响应信封",
             "",
             "所有 JSON 响应都遵循此结构:",
             "",
             "```json",
             "{",
             '  "state": "ok" | "error",',
             '  "message": "",',
             '  "special": "",',
             '  "vipMessage": "",',
             '  "isLogin": 0 | 1,',
             '  "errorCode": 0,',
             '  "data": { ... }',
             "}",
             "```",
             "",
             "### 错误码",
             "",
             "| errorCode | 含义 |",
             "| --- | --- |",
             "| 0 | 成功 |",
             "| -500 / 401x | 认证失效,需要重新登录 |",
             "| 202 | 参数错误 |",
             "| 403 | 无权限 / VIP 限制 |",
             "| state=error 且 message 含 \"风控\" | 触发反爬 |",
             "",
             ]

    by_cat = defaultdict(list)
    for e in endpoints:
        by_cat[e["category"]].append(e)

    lines.append("## 接口分类\n")
    for cat in sorted(by_cat.keys()):
        lines.append(f"- [{cat}](#{cat}) — {len(by_cat[cat])} 个")
    lines.append("")

    for cat in sorted(by_cat.keys()):
        lines.append(f"\n## {cat}\n")
        for e in by_cat[cat]:
            lines.append(f"### `{e['method']} {e['path']}`\n")
            if e["description"]:
                lines.append(f"**{e['description']}**\n")
            lines.append(f"- Host: `{e['host']}`")
            lines.append(f"- ID: `{e['id']}`")
            lines.append(f"- HAR 调用次数: {e['call_count']}")
            if e["params_query"]:
                lines.append("\n**Query 参数:**\n")
                lines.append("| 参数 | 类型 | 示例 |")
                lines.append("| --- | --- | --- |")
                for k, v in e["params_query"].items():
                    sample = v.get("sample", "")
                    sample_str = str(sample)[:60].replace("|", "\\|")
                    lines.append(f"| `{k}` | {v.get('type', 'string')} | `{sample_str}` |")
            if e["params_body"]:
                lines.append("\n**Body 参数:**\n")
                lines.append("| 参数 | 类型 | 示例 |")
                lines.append("| --- | --- | --- |")
                for k, v in e["params_body"].items():
                    sample = v.get("sample", "")
                    sample_str = str(sample)[:60].replace("|", "\\|")
                    lines.append(f"| `{k}` | {v.get('type', 'string')} | `{sample_str}` |")
            if e.get("post_examples"):
                lines.append("\n**POST 请求体示例:**\n")
                lines.append("```json")
                lines.append(e["post_examples"][0][:1000])
                lines.append("```")
            if e["response_sample"]:
                lines.append("\n**响应示例:**\n")
                lines.append("```json")
                lines.append(e["response_sample"][:1200])
                lines.append("```")
            lines.append("")

    return "\n".join(lines)


def main():
    root = Path(__file__).resolve().parent.parent
    if len(sys.argv) >= 2:
        har_path = Path(sys.argv[1]).resolve()
    else:
        # Fall back to any *.har in the project root
        candidates = sorted(root.glob("*.har"))
        if not candidates:
            print("Usage: har_to_endpoints.py <path-to-har>", file=sys.stderr)
            print("  or drop a *.har in the project root", file=sys.stderr)
            sys.exit(1)
        har_path = candidates[0]
    if not har_path.exists():
        print(f"HAR not found: {har_path}", file=sys.stderr)
        sys.exit(1)
    print(f"Loading {har_path}...", file=sys.stderr)
    har = load_har(har_path)
    registry = collect_endpoints(har)
    print(f"Registry size: {len(registry)}", file=sys.stderr)

    endpoints = finalize(registry)

    out_json = root / "tyc" / "data" / "endpoints.json"
    out_json.parent.mkdir(parents=True, exist_ok=True)
    with out_json.open("w") as f:
        json.dump(endpoints, f, ensure_ascii=False, indent=2)
    print(f"Wrote {out_json}", file=sys.stderr)

    md = gen_markdown(endpoints)
    out_md = root / "docs" / "API.md"
    out_md.parent.mkdir(parents=True, exist_ok=True)
    with out_md.open("w") as f:
        f.write(md)
    print(f"Wrote {out_md}", file=sys.stderr)

    # Summary by category
    cats = defaultdict(int)
    for e in endpoints:
        cats[e["category"]] += 1
    for c, n in sorted(cats.items(), key=lambda x: -x[1]):
        print(f"  {c:10s} {n}", file=sys.stderr)


if __name__ == "__main__":
    main()
