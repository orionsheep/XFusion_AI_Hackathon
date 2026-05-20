from datetime import date
import json

from bid_aggregator.nlp import parse_query
from bid_aggregator.sources import (
    AnhuiGovernmentProcurementSource,
    BidcenterLoginSource,
    CCGPSource,
    CebpubServiceSource,
    GGZYSource,
    JianyuLoginSource,
    ZcyProvinceSource,
    _is_ccgp_limited_page,
)


CEB_LIST_HTML = """
<html><body>
<table class="table_text">
  <tr>
    <th>招标公告名称</th><th>所属行业</th><th>所属地区</th><th>来源渠道</th><th>公告发布时间</th><th>开标时间</th>
  </tr>
  <tr>
    <td style="text-align: left;" name="imgShow" id="2026-04-07 18:44:27">
      <a href="javascript:urlOpen('8a94947595375a5b019d678b2c5b26b1')" title="基于软件工厂的航电软件设计集成包-招标公告">基于软件工厂的航电软件设计集成包-招标公告</a>
    </td>
    <td><span title="信息电子">信息电子</span></td>
    <td><span title="上海">【上海】</span></td>
    <td>中招联合招标采购平台</td>
    <td>2026-04-07</td>
    <td name="openTime" id="2026-04-28 09:00:00">加载中...</td>
  </tr>
</table>
</body></html>
"""


def test_ceb_listing_parser_extracts_core_fields():
    intent = parse_query("最近1个月上海软件招标信息都有哪些", today=date(2026, 5, 17))
    source = CebpubServiceSource(max_results=10, delay=0)

    records = source.parse_listing(CEB_LIST_HTML, intent)

    assert len(records) == 1
    assert "招标公告" in records[0].title
    assert records[0].publish_date == "2026-04-07"
    assert records[0].deadline == "2026-04-28 09:00:00"
    assert records[0].source == "中国招标投标公共服务平台"
    assert records[0].url == "https://ctbpsp.com/#/bulletinDetail?uuid=8a94947595375a5b019d678b2c5b26b1&inpvalue=&dataSource=0&tenderAgency="
    assert "所属行业" in records[0].summary


def test_jianyu_login_source_requires_cookie_without_fake_records():
    intent = parse_query("最近1个月软件招标信息都有哪些", today=date(2026, 5, 17))
    source = JianyuLoginSource(cookie="", delay=0)

    result = source.safe_fetch(intent)

    assert result.requires_login is True
    assert result.authenticated is False
    assert result.records == []
    assert "JIANYU_COOKIE" in (result.error or "")


def test_bidcenter_login_source_requires_cookie_without_fake_records():
    intent = parse_query("最近1个月软件招标信息都有哪些", today=date(2026, 5, 17))
    source = BidcenterLoginSource(cookie="", delay=0)

    result = source.safe_fetch(intent)

    assert result.requires_login is True
    assert result.authenticated is False
    assert result.records == []
    assert "Cookie" in (result.error or "")


def test_ggzy_parses_current_official_trading_api_payload():
    payload = {
        "code": 200,
        "message": "success",
        "data": {
            "records": [
                {
                    "title": "关于不间断服务器系统项目的中标公告",
                    "publishTime": "2026-05-16",
                    "url": "/information/deal/html/a/320000/0202/20260516/example.html",
                    "businessTypeText": "政府采购",
                    "informationTypeText": "中标公告",
                    "provinceText": "江苏省",
                    "transactionSourcesPlatformText": "某交易平台",
                }
            ]
        },
    }
    source = GGZYSource(max_results=10, delay=0)

    records = source._parse_listing_json(payload, "https://www.ggzy.gov.cn/information/pubTradingInfo/getTradList")

    assert len(records) == 1
    assert "服务器" in records[0].title
    assert records[0].publish_date == "2026-05-16"
    assert records[0].url == "https://www.ggzy.gov.cn/information/deal/html/a/320000/0202/20260516/example.html"
    assert "政府采购" in records[0].summary


def test_ccgp_limited_page_detector_handles_markers():
    assert _is_ccgp_limited_page('<html><title>frequent access</title></html>', 'search')
    assert _is_ccgp_limited_page('<html>too many requests</html>', 'search')
    assert not _is_ccgp_limited_page('<html><title>normal result</title></html>', 'normal result')


def test_ggzy_fetch_uses_fallback_chain_until_non_empty(monkeypatch):
    intent = type('Intent', (), {'keyword': 'server', 'region': '安徽', 'start_date': date(2026, 4, 18), 'end_date': date(2026, 5, 18)})()
    source = GGZYSource(max_results=10, delay=0)
    calls = []

    def fake_search(keyword, region, start_date, end_date):
        calls.append((keyword, region))
        if keyword == '采购' and region == '安徽':
            return [object()]
        return []

    monkeypatch.setattr(source, '_search_once', fake_search)
    records = source.fetch(intent)

    assert len(records) == 1
    assert source.last_strategy == 'fallback(region+采购)'
    assert calls[0] == ('server', '安徽')
    assert ('采购', '安徽') in calls


def test_ccgp_safe_fetch_exposes_strategy_on_limited_error(monkeypatch):
    intent = type('Intent', (), {'keyword': 'server', 'region': '安徽', 'start_date': date(2026, 4, 18), 'end_date': date(2026, 5, 18)})()
    source = CCGPSource(max_results=10, delay=0)
    source.last_strategy = 'fallback(national+regional-keyword)'
    monkeypatch.setattr(source, 'fetch', lambda _: (_ for _ in ()).throw(RuntimeError('limited')))

    result = source.safe_fetch(intent)

    assert result.records == []
    assert 'limited' in (result.error or '')
    assert result.search_strategy == 'fallback(national+regional-keyword)'


def test_ccgp_uses_static_listing_when_search_is_limited(monkeypatch):
    intent = type('Intent', (), {'keyword': '服务器', 'region': '安徽', 'start_date': date(2026, 4, 18), 'end_date': date(2026, 5, 18)})()
    source = CCGPSource(max_results=10, delay=0)

    class Response:
        url = 'http://search.ccgp.gov.cn/bxsearch'
        text = '<html><title>频繁访问!中国政府采购网</title>频繁访问</html>'

    monkeypatch.setattr(source, 'get', lambda *args, **kwargs: Response())
    def fake_static_listing(intent):
        source.last_strategy = 'fallback(ccgp-static-listing)'
        return [object()]

    monkeypatch.setattr(source, '_fetch_static_listing', fake_static_listing)

    records = source.fetch(intent)

    assert len(records) == 1
    assert source.last_strategy == 'fallback(ccgp-static-listing)'


def test_anhui_government_procurement_parser_extracts_portal_results():
    payload = {
        'success': True,
        'result': {
            'data': {
                'total': 1,
                'data': [
                    {
                        'articleId': 'abc==',
                        'parentId': 541080,
                        'firstCode': 'ZcyAnnouncement',
                        'title': '安徽大学EDA仿真<em>服务器</em>采购项目公开招标公告',
                        'content': '潜在投标人应获取招标文件，并于2026年06月09日提交。',
                        'publishDate': 1778835121000,
                        'districtName': '安徽省本级',
                        'pathName': '采购公告 | 采购公告 | 公开招标公告',
                        'gpCatalogName': '服务器【集中采购】',
                        'procurementMethod': '公开招标',
                        'projectCode': '2026BFAHZ50025',
                        'projectName': '安徽大学EDA仿真服务器采购项目',
                        'purchaseName': '安徽大学',
                        'budgetPrice': '900000',
                        'bidOpeningTime': 1780970400000,
                    }
                ],
            }
        },
    }
    source = AnhuiGovernmentProcurementSource(max_results=10, delay=0)

    records = source._parse_portal_payload(payload)

    assert len(records) == 1
    assert records[0].source == '安徽政府采购网'
    assert records[0].publish_date == '2026-05-15'
    assert '服务器' in records[0].title
    assert '公开招标' in records[0].summary
    assert records[0].deadline == '2026-06-09'
    assert 'articleId=abc%3D%3D' in records[0].url


def test_zcy_province_source_uses_city_or_district_in_keyword():
    city_intent = parse_query('最近1个月苏州服务器采购信息都有哪些', today=date(2026, 5, 18))
    district_intent = parse_query('最近1个月浦东新区软件采购信息都有哪些', today=date(2026, 5, 18))
    zhejiang_source = ZcyProvinceSource('浙江', max_results=10, delay=0)
    shanghai_source = ZcyProvinceSource('上海', max_results=10, delay=0)

    assert zhejiang_source.fetch(city_intent) == []
    assert zhejiang_source.last_strategy == 'skipped(region-not-covered)'
    assert shanghai_source._search_keyword(district_intent) == '软件 浦东新区 上海'


def test_bidcenter_login_source_parses_mobile_json_payload():
    payload = {
        'Ret': True,
        'Other': json.dumps(
            [
                {
                    'Zbid': '419671828',
                    'Title': "宁安市公安局<font style='color:#f00;'>服务器</font>比价采购需求公告",
                    'Type': '1',
                    'City': '黑龙江',
                    'Xdiqu': '宁安市',
                    'Time': '1分钟前',
                    'Bs': '0',
                }
            ],
            ensure_ascii=False,
        ),
        'Infocount': 1,
    }
    source = BidcenterLoginSource(cookie='SESSION=abc', max_results=10, delay=0)

    records = source._parse_search_payload(payload)

    assert len(records) == 1
    assert records[0].source == '采招网（登录态）'
    assert '服务器' in records[0].title
    assert records[0].publish_date == '1分钟前'
    assert records[0].url == 'https://m.bidcenter.com.cn/news-1-419671828.html?backurl=%2fsearch.html'
    assert '黑龙江' in records[0].summary


def test_bidcenter_login_source_hydrates_detail_body_and_attachments(monkeypatch):
    intent = parse_query('最近1个月黑龙江服务器招标信息都有哪些', today=date(2026, 5, 18))
    payload = {
        'Ret': True,
        'Other': json.dumps(
            [
                {
                    'Zbid': '419671828',
                    'Title': "宁安市公安局<font style='color:#f00;'>服务器</font>比价采购需求公告",
                    'Type': '1',
                    'City': '黑龙江',
                    'Xdiqu': '宁安市',
                    'Time': '2026-05-18',
                    'Bs': '1',
                }
            ],
            ensure_ascii=False,
        ),
        'Infocount': 1,
    }
    detail_html = """
    <html><body>
      <article class="content">
        <h1>宁安市公安局服务器比价采购需求公告</h1>
        <p>完整正文：本项目采购服务器、存储和配套维保服务，开标时间为2026-05-25。</p>
        <a href="/files/server.docx">采购文件</a>
      </article>
    </body></html>
    """

    class Response:
        def __init__(self, *, url, text='', payload=None):
            self.url = url
            self.text = text
            self._payload = payload
            self.encoding = 'utf-8'

        def raise_for_status(self):
            return None

        def json(self):
            return self._payload

    source = BidcenterLoginSource(cookie='SESSION=abc', max_results=10, delay=0)

    def fake_get(url, **kwargs):
        if 'SearchHandler.aspx' in url:
            return Response(url=url, payload=payload)
        return Response(url=url, text=detail_html)

    monkeypatch.setattr(source.session, 'get', fake_get)

    records = source.fetch(intent)

    assert len(records) == 1
    assert '完整正文' in records[0].summary
    assert records[0].deadline == '2026-05-25'
    assert records[0].attachment_urls == ['https://m.bidcenter.com.cn/files/server.docx']

