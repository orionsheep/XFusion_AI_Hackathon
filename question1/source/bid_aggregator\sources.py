from __future__ import annotations

from abc import ABC, abstractmethod
from datetime import date, datetime
import json
import re
import time
from urllib.parse import quote, urljoin
import warnings

from bs4 import BeautifulSoup
warnings.filterwarnings("ignore", message="urllib3 v2 only supports OpenSSL")
import requests
import urllib3

from .cleaning import clean_text, extract_deadline
from .models import QueryIntent, SourceResult, TenderRecord, normalize_space, unique_preserve_order

try:  # Optional open-source article extractor; BeautifulSoup remains the fallback.
    import trafilatura
except Exception:  # pragma: no cover - optional dependency varies by environment.
    trafilatura = None


urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

ATTACHMENT_RE = re.compile(r"\.(?:pdf|doc|docx|xls|xlsx|zip|rar)(?:$|\?)", re.I)
DATE_RE = re.compile(r"(\d{4}[\-/年]\d{1,2}[\-/月]\d{1,2})")


class TenderSource(ABC):
    name: str
    requires_login = False
    login_cookie_key = ""
    login_cookie_env = ""
    authority_tier = "公开源"
    coverage = "全国"
    smoke_status = "not-checked"

    def __init__(self, max_results: int = 10, timeout: int = 12, delay: float = 0.8, cookie: str = "") -> None:
        self.max_results = max_results
        self.timeout = timeout
        self.delay = delay
        self.cookie = cookie
        self.last_strategy: str | None = None
        self.matched_region: str | None = None
        self.session = requests.Session()
        self.session.headers.update(
            {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                "Chrome/124.0 Safari/537.36",
                "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.6",
            }
        )
        if cookie:
            self.session.headers.update({"Cookie": cookie})

    def safe_fetch(self, intent: QueryIntent) -> SourceResult:
        if self.requires_login and not self.cookie:
            cookie_key = self.login_cookie_key or "jianyu360"
            cookie_env = self.login_cookie_env or "JIANYU_COOKIE"
            return SourceResult(
                self.name,
                [],
                error=(
                    "登录 Cookie 未配置，已跳过登录态抓取；请先将 Cookie 填入 "
                    f"config.json 的 login_cookies.{cookie_key}，或设置 {cookie_env} 环境变量。"
                ),
                authenticated=False,
                requires_login=True,
                search_strategy=self.last_strategy,
                authority_tier=self.authority_tier,
                coverage=self.coverage,
                matched_region=self.matched_region,
                smoke_status=self.smoke_status,
            )
        try:
            records = self.fetch(intent)
            return SourceResult(
                self.name,
                records[: self.max_results],
                authenticated=bool(self.cookie),
                requires_login=self.requires_login,
                search_strategy=self.last_strategy,
                authority_tier=self.authority_tier,
                coverage=self.coverage,
                matched_region=self.matched_region,
                smoke_status=self.smoke_status,
            )
        except Exception as exc:  # pragma: no cover
            return SourceResult(
                self.name,
                [],
                error=f"{type(exc).__name__}: {exc}",
                authenticated=bool(self.cookie),
                requires_login=self.requires_login,
                search_strategy=self.last_strategy,
                authority_tier=self.authority_tier,
                coverage=self.coverage,
                matched_region=self.matched_region,
                smoke_status=self.smoke_status,
            )

    @abstractmethod
    def fetch(self, intent: QueryIntent) -> list[TenderRecord]:
        raise NotImplementedError

    def get(self, url: str, **kwargs) -> requests.Response:
        response = self.session.get(url, timeout=self.timeout, **kwargs)
        if not response.encoding or response.encoding.lower() == "iso-8859-1":
            response.encoding = response.apparent_encoding or "utf-8"
        response.raise_for_status()
        return response

    def polite_pause(self) -> None:
        if self.delay > 0:
            time.sleep(self.delay)


class CCGPSource(TenderSource):
    name = "中国政府采购网"
    authority_tier = "国家官方"

    def fetch(self, intent: QueryIntent) -> list[TenderRecord]:
        self.last_strategy = "primary(region+keyword)"
        params = {
            "searchtype": "1",
            "page_index": "1",
            "bidSort": "0",
            "buyerName": "",
            "projectId": "",
            "pinMu": "0",
            "bidType": "0",
            "dbselect": "bidx",
            "kw": intent.keyword,
            "start_time": intent.start_date.strftime("%Y:%m:%d"),
            "end_time": intent.end_date.strftime("%Y:%m:%d"),
            "timeType": "6",
            "displayZone": getattr(intent, "province", None) or intent.region or "",
            "zoneId": "",
            "pppStatus": "0",
            "agentName": "",
        }
        response = self.get("http://search.ccgp.gov.cn/bxsearch", params=params)
        title = _extract_title(response.text)
        if _is_ccgp_limited_page(response.text, title):
            records = self._fetch_static_listing(intent)
            if records:
                return records
            raise RuntimeError("中国政府采购网触发反爬限制（频繁访问），静态公告兜底未命中。")

        links = _extract_candidate_links(response.text, response.url, intent.keyword)
        if not links and intent.region:
            self.last_strategy = "fallback(national+regional-keyword)"
            fallback = dict(params)
            fallback["displayZone"] = ""
            fallback["kw"] = _regional_keyword(intent)
            response = self.get("http://search.ccgp.gov.cn/bxsearch", params=fallback)
            title = _extract_title(response.text)
            if _is_ccgp_limited_page(response.text, title):
                records = self._fetch_static_listing(intent)
                if records:
                    return records
                raise RuntimeError("中国政府采购网触发反爬限制（频繁访问），静态公告兜底未命中。")
            links = _extract_candidate_links(response.text, response.url, intent.keyword)

        return [self._detail_to_record(url, item_title) for item_title, url in links[: self.max_results]]

    def _fetch_static_listing(self, intent: QueryIntent) -> list[TenderRecord]:
        self.last_strategy = "fallback(ccgp-static-listing)"
        listing_urls = [
            "https://www.ccgp.gov.cn/cggg/dfgg/index.htm",
            "https://www.ccgp.gov.cn/cggg/dfgg/index_1.htm",
            "https://www.ccgp.gov.cn/cggg/dfgg/index_2.htm",
            "https://www.ccgp.gov.cn/cggg/zygg/index.htm",
            "https://www.ccgp.gov.cn/cggg/zygg/index_1.htm",
        ]
        links: list[tuple[str, str]] = []
        for listing_url in listing_urls:
            try:
                response = self.get(listing_url)
            except Exception:
                continue
            links.extend(_extract_candidate_links(response.text, response.url, intent.keyword))

        ranked_links = [
            (item_title, url)
            for item_title, url in sorted(
                _unique_link_pairs(links),
                key=lambda pair: _candidate_score(pair[0], intent.keyword, intent.region),
                reverse=True,
            )
            if _candidate_score(item_title, intent.keyword, intent.region) > 0
        ]

        records: list[TenderRecord] = []
        for item_title, url in ranked_links[: self.max_results]:
            self.polite_pause()
            try:
                records.append(self._detail_to_record(url, item_title))
            except Exception:
                records.append(
                    TenderRecord(
                        title=item_title,
                        publish_date=_extract_date(item_title),
                        source=self.name,
                        url=url,
                        summary="中国政府采购网搜索入口受限；该记录来自可访问的静态公告列表兜底。",
                    )
                )
        return records

    def _detail_to_record(self, url: str, title: str) -> TenderRecord:
        self.polite_pause()
        response = self.get(url)
        text, attachments = _extract_detail(response.text, response.url)
        publish_date = _extract_date(response.text)
        return TenderRecord(
            title=title or _extract_title(response.text),
            publish_date=publish_date,
            source=self.name,
            url=url,
            summary=clean_text(text),
            attachment_urls=attachments,
            deadline=extract_deadline(text),
        )


class GGZYSource(TenderSource):
    name = "全国公共资源交易平台"
    authority_tier = "国家官方"

    PROVINCE_CODES = {
        "北京": "110000",
        "天津": "120000",
        "河北": "130000",
        "山西": "140000",
        "内蒙古": "150000",
        "辽宁": "210000",
        "吉林": "220000",
        "黑龙江": "230000",
        "上海": "310000",
        "江苏": "320000",
        "浙江": "330000",
        "安徽": "340000",
        "福建": "350000",
        "江西": "360000",
        "山东": "370000",
        "河南": "410000",
        "湖北": "420000",
        "湖南": "430000",
        "广东": "440000",
        "广西": "450000",
        "海南": "460000",
        "重庆": "500000",
        "四川": "510000",
        "贵州": "520000",
        "云南": "530000",
        "西藏": "540000",
        "陕西": "610000",
        "甘肃": "620000",
        "青海": "630000",
        "宁夏": "640000",
        "新疆": "650000",
    }

    def fetch(self, intent: QueryIntent) -> list[TenderRecord]:
        province_region = getattr(intent, "province", None) or intent.region
        attempts = [
            ("primary(region+keyword)", intent.keyword, province_region),
            ("fallback(national+keyword)", intent.keyword, None),
            ("fallback(region+采购)", "采购", province_region),
            ("fallback(region+招标)", "招标", province_region),
            ("fallback(national+采购)", "采购", None),
            ("fallback(national+招标)", "招标", None),
        ]
        for strategy, keyword, region in attempts:
            records = self._search_once(keyword, region, intent.start_date, intent.end_date)
            if records:
                self.last_strategy = strategy
                return self._hydrate_detail_records(records)
        self.last_strategy = "all-fallbacks-empty"
        return []

    def _hydrate_detail_records(self, records: list[TenderRecord]) -> list[TenderRecord]:
        for record in records:
            self.polite_pause()
            try:
                detail = self.get(record.url, verify=False)
                text, attachments = _extract_detail(detail.text, detail.url)
            except Exception:
                continue
            _merge_detail_into_record(record, text, attachments)
        return records

    def _search_once(self, keyword: str, region: str | None, start_date: date, end_date: date) -> list[TenderRecord]:
        data = {
            "TIMEBEGIN": start_date.isoformat(),
            "TIMEEND": end_date.isoformat(),
            "SOURCE_TYPE": "1",
            "DEAL_TIME": "02",
            "PAGENUMBER": "1",
            "FINDTXT": keyword,
        }
        province_code = self.PROVINCE_CODES.get(region or "", "0")
        if province_code != "0":
            data["DEAL_PROVINCE"] = province_code

        response = self.session.post(
            "https://www.ggzy.gov.cn/information/pubTradingInfo/getTradList",
            data=data,
            headers={
                "Accept": "application/json, text/javascript, */*; q=0.01",
                "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
                "Referer": "https://www.ggzy.gov.cn/deal/dealList.html",
                "Origin": "https://www.ggzy.gov.cn",
                "X-Requested-With": "XMLHttpRequest",
            },
            timeout=self.timeout,
            verify=False,
        )
        if not response.encoding or response.encoding.lower() == "iso-8859-1":
            response.encoding = response.apparent_encoding or "utf-8"
        response.raise_for_status()
        return self._parse_listing_json(response.json(), response.url)

    def _parse_listing_json(self, payload: dict, base_url: str) -> list[TenderRecord]:
        data = payload.get("data") or {}
        rows = data.get("records") if isinstance(data, dict) else data
        if not isinstance(rows, list):
            rows = []

        records: list[TenderRecord] = []
        for row in rows[: self.max_results]:
            title = normalize_space(str(row.get("title") or row.get("name") or row.get("bulletinTitle") or ""))
            url = str(row.get("url") or row.get("link") or row.get("href") or "")
            if not title or not url:
                continue
            publish_date = normalize_space(str(row.get("publishTime") or row.get("time") or row.get("date") or ""))
            summary_parts = [
                row.get("businessTypeText"),
                row.get("informationTypeText"),
                row.get("provinceText"),
                row.get("cityText"),
                row.get("transactionSourcesPlatformText"),
                row.get("bodyContent"),
            ]
            records.append(
                TenderRecord(
                    title=title,
                    publish_date=publish_date,
                    source=self.name,
                    url=urljoin(base_url, url),
                    summary=clean_text("；".join(str(part) for part in summary_parts if part)),
                    deadline=normalize_space(str(row.get("deadline") or "")),
                )
            )
        return records


class JianyuLoginSource(TenderSource):
    name = "剑鱼标讯（登录态）"
    requires_login = True
    login_cookie_key = "jianyu360"
    login_cookie_env = "JIANYU_COOKIE"
    authority_tier = "登录态"

    def fetch(self, intent: QueryIntent) -> list[TenderRecord]:
        self.last_strategy = "login-cookie-search"
        search_keyword = _regional_keyword(intent)
        response = self.get(
            "https://www.jianyu360.cn/jylab/supsearch/index.html",
            params={"keywords": search_keyword, "searchType": "bid", "page": "1"},
        )
        links = _extract_candidate_links(response.text, response.url, intent.keyword)
        records: list[TenderRecord] = []
        for title, url in links[: self.max_results]:
            self.polite_pause()
            try:
                detail = self.get(url)
                text, attachments = _extract_detail(detail.text, detail.url)
                records.append(
                    TenderRecord(
                        title=title or _extract_title(detail.text),
                        publish_date=_extract_date(detail.text),
                        source=self.name,
                        url=url,
                        summary=clean_text(text),
                        attachment_urls=attachments,
                        deadline=extract_deadline(text),
                    )
                )
            except Exception:
                records.append(
                    TenderRecord(
                        title=title,
                        publish_date="",
                        source=self.name,
                        url=url,
                        summary="详情页需登录或暂不可访问。",
                    )
                )
        return records


class BidcenterLoginSource(TenderSource):
    name = "采招网（登录态）"
    requires_login = True
    login_cookie_key = "bidcenter"
    login_cookie_env = "BIDCENTER_COOKIE"
    authority_tier = "登录态"

    def fetch(self, intent: QueryIntent) -> list[TenderRecord]:
        self.last_strategy = "login-cookie-json-search"
        search_keyword = _regional_keyword(intent)
        response = self.session.get(
            "https://m.bidcenter.com.cn/JsonHandler/SearchHandler.aspx",
            params={
                "page": "1",
                "pagesize": str(self.max_results),
                "diqu": "0",
                # The mobile endpoint expects the keyword to be encoded before
                # requests applies query-string encoding, matching its own JS.
                "keywords": quote(search_keyword),
                "type": "",
                "time": "11",
                "fanwei": "0",
                "moshi": "0",
                "sort": "0",
            },
            headers={
                "Referer": "https://m.bidcenter.com.cn/search.html",
                "User-Agent": (
                    "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) "
                    "AppleWebKit/605.1.15 Mobile/15E148"
                ),
            },
            timeout=self.timeout,
            verify=False,
        )
        response.raise_for_status()
        payload = response.json()
        return self._hydrate_detail_records(self._parse_search_payload(payload))

    def _hydrate_detail_records(self, records: list[TenderRecord]) -> list[TenderRecord]:
        for record in records:
            self.polite_pause()
            try:
                detail = self.get(record.url, verify=False)
                text, attachments = _extract_detail(detail.text, detail.url)
            except Exception:
                continue
            _merge_detail_into_record(record, text, attachments)
        return records

    def _parse_search_payload(self, payload: dict) -> list[TenderRecord]:
        if not payload.get("Ret"):
            return []
        rows = payload.get("Other") or "[]"
        if isinstance(rows, str):
            rows = json.loads(rows)
        if not isinstance(rows, list):
            rows = []

        records: list[TenderRecord] = []
        for row in rows[: self.max_results]:
            title = _strip_html_fragment(str(row.get("Title") or ""))
            zbid = normalize_space(str(row.get("Zbid") or ""))
            notice_type = normalize_space(str(row.get("Type") or "1"))
            if not title or not zbid:
                continue
            city = normalize_space(str(row.get("City") or ""))
            district = normalize_space(str(row.get("Xdiqu") or ""))
            self.matched_region = district or city or self.matched_region
            url = f"https://m.bidcenter.com.cn/news-{notice_type}-{zbid}.html?backurl=%2fsearch.html"
            summary = clean_text(
                "；".join(
                    part
                    for part in [
                        _bidcenter_notice_type(notice_type),
                        city and f"省份/城市：{city}",
                        district and f"地区：{district}",
                        row.get("Time") and f"发布时间：{row.get('Time')}",
                        row.get("Bs") in {"1", "2"} and "包含标书/附件提示",
                    ]
                    if part
                )
            )
            records.append(
                TenderRecord(
                    title=title,
                    publish_date=normalize_space(str(row.get("Time") or "")),
                    source=self.name,
                    url=url,
                    summary=summary,
                    deadline=extract_deadline(summary),
                )
            )
        return records


class ZcyProvinceSource(TenderSource):
    authority_tier = "省级官方"
    coverage = "省级"

    PROVINCE_PORTALS = {
        "安徽": {
            "name": "安徽政府采购网",
            "base_url": "https://www.ccgp-anhui.gov.cn",
            "smoke_status": "verified",
        },
        "浙江": {
            "name": "浙江政府采购网",
            "base_url": "https://zfcg.czt.zj.gov.cn",
            "smoke_status": "verified",
        },
        "上海": {
            "name": "上海政府采购网",
            "base_url": "https://www.zfcg.sh.gov.cn",
            "smoke_status": "verified",
        },
    }

    def __init__(
        self,
        province: str,
        max_results: int = 10,
        timeout: int = 12,
        delay: float = 0.8,
        cookie: str = "",
    ) -> None:
        self.province = province
        portal = self.PROVINCE_PORTALS[province]
        self.name = portal["name"]
        self.base_url = portal["base_url"].rstrip("/")
        self.smoke_status = portal["smoke_status"]
        self.coverage = province
        super().__init__(max_results=max_results, timeout=timeout, delay=delay, cookie=cookie)

    def fetch(self, intent: QueryIntent) -> list[TenderRecord]:
        if getattr(intent, "province", None) and intent.province != self.province:
            self.last_strategy = "skipped(region-not-covered)"
            return []

        self.last_strategy = "primary(portal/all)"
        search_keyword = self._search_keyword(intent)
        self.matched_region = (
            getattr(intent, "district", None)
            or getattr(intent, "city", None)
            or getattr(intent, "province", None)
            or self.province
        )
        payload = {
            "keyword": search_keyword,
            "firstCode": None,
            "secondCode": None,
            "districtCode": None,
            "publishDateBegin": intent.start_date.isoformat(),
            "publishDateEnd": intent.end_date.isoformat(),
            "pageNo": 1,
            "pageSize": self.max_results,
            "isTitleSearch": None,
            "order": "desc",
            "leaf": "0",
        }
        response = self.session.post(
            f"{self.base_url}/portal/all",
            json=payload,
            headers={
                "Content-Type": "application/json;charset=UTF-8",
                "Referer": f"{self.base_url}/site/search",
                "Origin": self.base_url,
            },
            timeout=self.timeout,
            verify=False,
        )
        response.raise_for_status()
        return self._parse_portal_payload(response.json())

    def _search_keyword(self, intent: QueryIntent) -> str:
        parts = [intent.keyword]
        for region_part in [getattr(intent, "district", None), getattr(intent, "city", None)]:
            if region_part and region_part not in intent.keyword:
                parts.append(region_part)
        return " ".join(parts)

    def _parse_portal_payload(self, payload: dict) -> list[TenderRecord]:
        container = ((payload.get("result") or {}).get("data") or {}) if isinstance(payload, dict) else {}
        rows = container.get("data") if isinstance(container, dict) else []
        if not isinstance(rows, list):
            rows = []

        records: list[TenderRecord] = []
        for row in rows[: self.max_results]:
            title = _strip_html_fragment(str(row.get("title") or row.get("projectName") or ""))
            if not title:
                continue
            content = _strip_html_fragment(str(row.get("content") or ""))
            publish_date = _format_epoch_millis(row.get("publishDate"))
            deadline = _format_epoch_millis(row.get("bidOpeningTime")) or extract_deadline(content)
            summary_parts = [
                row.get("pathName"),
                row.get("districtName"),
                row.get("gpCatalogName"),
                row.get("procurementMethod"),
                row.get("projectCode"),
                row.get("projectName"),
                row.get("purchaseName"),
                row.get("budgetPrice") and f"预算：{row.get('budgetPrice')}",
                content,
            ]
            article_id = quote(str(row.get("articleId") or ""), safe="")
            parent_id = row.get("parentId")
            first_code = quote(str(row.get("firstCode") or ""), safe="")
            url = f"{self.base_url}/luban/detail?categoryCode={first_code}&articleId={article_id}"
            if parent_id:
                url += f"&parentId={quote(str(parent_id), safe='')}"
            records.append(
                TenderRecord(
                    title=title,
                    publish_date=publish_date,
                    source=self.name,
                    url=url,
                    summary=clean_text("；".join(str(part) for part in summary_parts if part)),
                    deadline=deadline,
                )
            )
        return records


class AnhuiGovernmentProcurementSource(ZcyProvinceSource):
    def __init__(self, max_results: int = 10, timeout: int = 12, delay: float = 0.8, cookie: str = "") -> None:
        super().__init__("安徽", max_results=max_results, timeout=timeout, delay=delay, cookie=cookie)


class ChinaBiddingSource(TenderSource):
    name = "中国采购与招标网"
    authority_tier = "商业兜底"

    def fetch(self, intent: QueryIntent) -> list[TenderRecord]:
        self.last_strategy = "primary(keyword+zone)"
        data = {"fullText": intent.keyword, "poClass": "BidNotice"}
        if intent.region:
            data["zoneCode"] = self._region_code(getattr(intent, "province", None) or intent.region)
        response = self.session.post(
            "https://www.chinabidding.com/search/proj.htm",
            data=data,
            timeout=self.timeout,
        )
        if not response.encoding or response.encoding.lower() == "iso-8859-1":
            response.encoding = response.apparent_encoding or "utf-8"
        response.raise_for_status()
        links = _extract_candidate_links(response.text, response.url, intent.keyword)

        records: list[TenderRecord] = []
        for title, url in links[: self.max_results]:
            self.polite_pause()
            try:
                detail = self.get(url)
                text, attachments = _extract_detail(detail.text, detail.url)
                records.append(
                    TenderRecord(
                        title=_compact_chinabidding_title(title),
                        publish_date=_extract_date(detail.text) or _extract_date(title),
                        source=self.name,
                        url=url,
                        summary=clean_text(f"{title} {text}"),
                        attachment_urls=attachments,
                        deadline=extract_deadline(text),
                    )
                )
            except Exception:
                records.append(
                    TenderRecord(
                        title=_compact_chinabidding_title(title),
                        publish_date=_extract_date(title),
                        source=self.name,
                        url=url,
                        summary=clean_text(title),
                    )
                )
        return records

    def _region_code(self, region: str) -> str:
        prefix = {
            "北京": "11*",
            "天津": "12*",
            "河北": "13*",
            "山西": "14*",
            "内蒙古": "15*",
            "辽宁": "21*",
            "吉林": "22*",
            "黑龙江": "23*",
            "上海": "31*",
            "江苏": "32*",
            "浙江": "33*",
            "安徽": "34*",
            "福建": "35*",
            "江西": "36*",
            "山东": "37*",
            "河南": "41*",
            "湖北": "42*",
            "湖南": "43*",
            "广东": "44*",
            "广西": "45*",
            "海南": "46*",
            "重庆": "50*",
            "四川": "51*",
            "贵州": "52*",
            "云南": "53*",
            "西藏": "54*",
            "陕西": "61*",
            "甘肃": "62*",
            "青海": "63*",
            "宁夏": "64*",
            "新疆": "65*",
        }
        return prefix.get(region, "")


class CebpubServiceSource(TenderSource):
    name = "中国招标投标公共服务平台"
    authority_tier = "国家官方"

    def fetch(self, intent: QueryIntent) -> list[TenderRecord]:
        self.last_strategy = "primary(word+days)"
        days = max(1, min((intent.end_date - intent.start_date).days + 1, 365))
        search_keyword = _regional_keyword(intent)
        response = self.session.get(
            "https://bulletin.cebpubservice.com/xxfbcmses/search/bulletin.html",
            params={
                "searchDate": intent.start_date.isoformat(),
                "dates": str(days),
                "word": search_keyword,
                "categoryId": "88",
                "industryName": "",
                "area": "",
                "status": "",
                "publishMedia": "",
                "sourceInfo": "",
                "showStatus": "1",
                "page": "1",
            },
            timeout=self.timeout,
            verify=False,
        )
        response.encoding = "utf-8"
        response.raise_for_status()
        return self.parse_listing(response.text, intent)

    def parse_listing(self, body: str, intent: QueryIntent) -> list[TenderRecord]:
        soup = BeautifulSoup(body, "lxml")
        records: list[TenderRecord] = []
        for row in soup.select("table.table_text tr")[1:]:
            cells = row.find_all("td")
            if len(cells) < 6:
                continue
            anchor = cells[0].find("a")
            if not anchor:
                continue
            title = normalize_space(anchor.get("title") or anchor.get_text(" ", strip=True))
            href = anchor.get("href", "")
            uuid_match = re.search(r"urlOpen\('([^']+)'\)", href)
            if not title or not uuid_match:
                continue
            industry = normalize_space(cells[1].get_text(" ", strip=True))
            area = normalize_space(cells[2].get_text(" ", strip=True)).strip("【】")
            channel = normalize_space(cells[3].get_text(" ", strip=True))
            publish_date = normalize_space(cells[4].get_text(" ", strip=True))
            open_time = normalize_space(cells[5].get("id") or cells[5].get_text(" ", strip=True))
            uuid = uuid_match.group(1)
            url = f"https://ctbpsp.com/#/bulletinDetail?uuid={uuid}&inpvalue=&dataSource=0&tenderAgency="
            summary = clean_text(
                f"{title} 所属行业：{industry} 所属地区：{area} 来源渠道：{channel} "
                f"公告发布时间：{publish_date} 开标/截止时间：{open_time}"
            )
            records.append(
                TenderRecord(
                    title=title,
                    publish_date=publish_date,
                    source=self.name,
                    url=url,
                    summary=summary,
                    deadline=open_time,
                )
            )
        return records[: self.max_results]


def build_sources(config: dict) -> list[TenderSource]:
    max_results = int(config.get("max_results_per_source", 10))
    timeout = int(config.get("request_timeout", 12))
    delay = float(config.get("polite_delay_seconds", 0.8))
    cookies = config.get("login_cookies", {}) or {}
    return [
        CebpubServiceSource(max_results=max_results, timeout=timeout, delay=delay),
        ChinaBiddingSource(max_results=max_results, timeout=timeout, delay=delay),
        JianyuLoginSource(max_results=max_results, timeout=timeout, delay=delay, cookie=cookies.get("jianyu360", "")),
        BidcenterLoginSource(max_results=max_results, timeout=timeout, delay=delay, cookie=cookies.get("bidcenter", "")),
        CCGPSource(max_results=max_results, timeout=timeout, delay=delay),
        *[
            ZcyProvinceSource(province, max_results=max_results, timeout=timeout, delay=delay)
            for province in ZcyProvinceSource.PROVINCE_PORTALS
        ],
        GGZYSource(max_results=max_results, timeout=timeout, delay=delay),
    ]


def _extract_candidate_links(body: str, base_url: str, keyword: str) -> list[tuple[str, str]]:
    soup = BeautifulSoup(body, "lxml")
    candidates: list[tuple[str, str]] = []
    for anchor in soup.find_all("a", href=True):
        title = normalize_space(anchor.get_text(" ", strip=True) or anchor.get("title", ""))
        href = anchor["href"]
        if not title or len(title) < 6:
            continue
        if keyword and keyword not in title and not any(char in title for char in keyword):
            continue
        if not _looks_like_tender(title, href):
            continue
        candidates.append((title, urljoin(base_url, href)))
    return _unique_link_pairs(candidates)


def _regional_keyword(intent: QueryIntent) -> str:
    region = (
        getattr(intent, "district", None)
        or getattr(intent, "city", None)
        or intent.region
        or getattr(intent, "province", None)
    )
    if region and region not in intent.keyword:
        return f"{region} {intent.keyword}"
    return intent.keyword


def _looks_like_tender(title: str, href: str) -> bool:
    text = f"{title} {href}".lower()
    return any(word in text for word in ["招标", "采购", "中标", "成交", "公告", "bid", "bulletin"])


def _candidate_score(title: str, keyword: str, region: str | None = None) -> int:
    score = 0
    if keyword and keyword in title:
        score += 20
    elif keyword and any(char in title for char in keyword):
        score += 2
    if region and region in title:
        score += 10
    if any(word in title for word in ["招标", "采购", "中标", "成交", "公告"]):
        score += 1
    return score


def _bidcenter_notice_type(notice_type: str) -> str:
    labels = {
        "1": "招标公告",
        "2": "招标预告",
        "3": "拟建项目",
        "4": "中标结果",
        "5": "采购信息",
        "6": "招标变更",
        "7": "标书下载",
        "8": "标书下载",
        "9": "拍卖转让",
        "12": "独家项目",
        "32": "土地挂牌",
    }
    return labels.get(str(notice_type), "招采信息")


def _extract_detail(body: str, base_url: str) -> tuple[str, list[str]]:
    soup = BeautifulSoup(body, "lxml")
    for tag in soup(["script", "style", "noscript", "header", "footer", "nav"]):
        tag.decompose()
    container = (
        soup.find(class_=re.compile("vF_detail|detail|content|article|main", re.I))
        or soup.find("article")
        or soup.find("body")
        or soup
    )
    text = ""
    if trafilatura is not None:
        try:
            text = trafilatura.extract(body, url=base_url, include_comments=False, include_tables=True) or ""
        except Exception:
            text = ""
    if not text:
        text = container.get_text(" ", strip=True)
    attachments = [
        urljoin(base_url, anchor["href"])
        for anchor in soup.find_all("a", href=True)
        if ATTACHMENT_RE.search(anchor["href"]) or ATTACHMENT_RE.search(anchor.get_text("", strip=True))
    ]
    return text, list(dict.fromkeys(attachments))


def _merge_detail_into_record(record: TenderRecord, text: str, attachments: list[str]) -> None:
    detail = clean_text(text, max_chars=1200)
    if detail and detail not in record.summary:
        if len(detail) > len(record.summary):
            record.summary = clean_text(f"{record.summary}；正文：{detail}", max_chars=1200)
        else:
            record.summary = clean_text(f"{record.summary}；详情补充：{detail}", max_chars=1200)
    record.attachment_urls = unique_preserve_order(record.attachment_urls + attachments)
    if not record.deadline:
        record.deadline = extract_deadline(text)


def _extract_title(body: str) -> str:
    soup = BeautifulSoup(body, "lxml")
    if soup.title and soup.title.string:
        return normalize_space(soup.title.string)
    heading = soup.find(["h1", "h2"])
    return normalize_space(heading.get_text(" ", strip=True) if heading else "未识别标题")


def _strip_html_fragment(value: str) -> str:
    text = normalize_space(BeautifulSoup(value, "lxml").get_text(" ", strip=True))
    return re.sub(r"(?<=[\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])", "", text)


def _format_epoch_millis(value) -> str:
    if value in (None, ""):
        return ""
    try:
        timestamp = int(value) / 1000
    except (TypeError, ValueError):
        return normalize_space(str(value))
    return datetime.fromtimestamp(timestamp).strftime("%Y-%m-%d")


def _is_ccgp_limited_page(body: str, title: str) -> bool:
    text = f"{title}\n{body[:1200]}".lower()
    markers = ("频繁访问", "访问过于频繁", "frequent access", "too many requests")
    return any(marker in text for marker in markers)


def _extract_date(body: str) -> str:
    matches = DATE_RE.findall(body)
    for raw in matches:
        normalized = raw.replace("年", "-").replace("月", "-").replace("日", "").replace("/", "-")
        year_match = re.match(r"(\d{4})", normalized)
        if year_match and int(year_match.group(1)) >= 2020:
            return normalized
    return ""


def _try_json(body: str):
    text = body.strip()
    if text.startswith("callback"):
        text = text[text.find("(") + 1 : text.rfind(")")]
    try:
        return json.loads(text)
    except Exception:
        return None


def _unique_link_pairs(pairs: list[tuple[str, str]]) -> list[tuple[str, str]]:
    seen: set[str] = set()
    result: list[tuple[str, str]] = []
    for title, url in pairs:
        key = url or title
        if key not in seen:
            seen.add(key)
            result.append((title, url))
    return result


def _compact_chinabidding_title(title: str) -> str:
    title = re.sub(r"^\[?招标公告\]?\s*", "", title)
    title = title.split(" 发布时间：", 1)[0]
    return normalize_space(title)
