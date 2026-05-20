from datetime import date

from bid_aggregator.cleaning import filter_records
from bid_aggregator.models import TenderRecord
from bid_aggregator.nlp import parse_query


def test_filter_records_rejects_common_server_false_positives():
    intent = parse_query("最近1个月安徽服务器招标信息都有哪些", today=date(2026, 5, 18))
    records = [
        TenderRecord(
            title="中国电信安徽公司2026年某单位国产化服务器建设项目招标公告",
            publish_date="2026-05-18",
            source="中国招标投标公共服务平台",
            url="https://example.com/server",
            summary="所属地区：安徽。采购国产化服务器设备。",
        ),
        TenderRecord(
            title="安徽鲁控环保有限公司臭氧发生器维修服务采购询价采购公告",
            publish_date="2026-05-07",
            source="中国招标投标公共服务平台",
            url="https://example.com/ozone",
            summary="所属地区：安徽。臭氧发生器维修服务采购。",
        ),
        TenderRecord(
            title="安徽某学校健身器材采购公告",
            publish_date="2026-05-06",
            source="安徽政府采购网",
            url="https://example.com/fitness",
            summary="采购健身器材一批。",
        ),
        TenderRecord(
            title="安徽医院医疗设备采购项目招标公告",
            publish_date="2026-05-05",
            source="中国政府采购网",
            url="https://example.com/medical",
            summary="所属地区：安徽。采购医疗设备。",
        ),
    ]

    filtered = filter_records(records, intent)

    assert [record.title for record in filtered] == [
        "中国电信安徽公司2026年某单位国产化服务器建设项目招标公告"
    ]


def test_filter_records_rejects_other_region_charging_pile_hits():
    intent = parse_query("最近三个月上海充电桩招标信息都有哪些", today=date(2026, 5, 18))
    records = [
        TenderRecord(
            title="上海漕河泾开发区科研项目充电桩工程采购公告",
            publish_date="2026-04-21",
            source="中国招标投标公共服务平台",
            url="https://example.com/shanghai",
            summary="所属地区：上海。充电桩工程采购。",
        ),
        TenderRecord(
            title="扎鲁特旗充换电设施建设三期项目（充电桩设备）招标公告",
            publish_date="2026-04-22",
            source="中国招标投标公共服务平台",
            url="https://example.com/neimeng",
            summary="所属地区：内蒙古。充电桩设备招标。",
        ),
        TenderRecord(
            title="株洲市芦淞区新能源汽车充电桩建设一期项目施工招标公告",
            publish_date="2026-04-20",
            source="中国招标投标公共服务平台",
            url="https://example.com/hunan",
            summary="所属地区：湖南。新能源汽车充电桩建设。",
        ),
    ]

    filtered = filter_records(records, intent)

    assert [record.title for record in filtered] == [
        "上海漕河泾开发区科研项目充电桩工程采购公告"
    ]


def test_filter_records_rejects_other_region_even_when_title_mentions_target_region():
    intent = parse_query("最近三个月上海充电桩招标信息都有哪些", today=date(2026, 5, 18))
    record = TenderRecord(
        title="上海能源科技有限公司充电桩设备采购公告",
        publish_date="2026-04-22",
        source="全国公共资源交易平台",
        url="https://example.com/hunan-project",
        summary="所属地区：湖南。新能源汽车充电桩设备采购。",
    )

    assert filter_records([record], intent) == []


def test_filter_records_rejects_same_province_other_city_project():
    intent = parse_query("最近1个月杭州软件招标信息都有哪些", today=date(2026, 5, 18))
    record = TenderRecord(
        title="杭州数字科技有限公司软件平台采购公告",
        publish_date="2026-05-10",
        source="浙江政府采购网",
        url="https://example.com/ningbo-project",
        summary="所属地区：宁波。业务系统软件平台采购。",
    )

    assert filter_records([record], intent) == []


def test_filter_records_keeps_target_provincial_source_when_region_omitted():
    intent = parse_query("最近1个月安徽服务器招标信息都有哪些", today=date(2026, 5, 18))
    record = TenderRecord(
        title="国产化服务器采购项目招标公告",
        publish_date="2026-05-10",
        source="安徽政府采购网",
        url="https://example.com/ah-server",
        summary="采购国产化服务器设备，摘要未重复省份。",
    )

    assert filter_records([record], intent) == [record]
