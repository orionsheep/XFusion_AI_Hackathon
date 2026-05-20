from datetime import date, datetime

import pytest

import bid_aggregator.nlp as nlp
from bid_aggregator.nlp import parse_query


TODAY = date(2026, 5, 18)


@pytest.mark.parametrize(
    ("query", "send_time"),
    [
        ("每天9点发送上海充电桩招标信息", "09:00"),
        ("每天早上九点发送最近1个月安徽服务器招标信息", "09:00"),
        ("每日09:30发送浙江软件招标信息", "09:30"),
        ("每天九点半发送广东交换机招标信息", "09:30"),
    ],
)
def test_parse_daily_schedule_times(query, send_time):
    intent = parse_query(query, today=TODAY)

    assert intent.frequency == "daily"
    assert intent.send_time == send_time


def test_parse_weekly_schedule_with_weekday_and_afternoon_time():
    intent = parse_query("最近2周浙江软件招标信息，每周五下午3点发送", today=TODAY)

    assert intent.keyword == "软件"
    assert intent.region == "浙江"
    assert intent.start_date == date(2026, 5, 4)
    assert intent.end_date == TODAY
    assert intent.frequency == "weekly"
    assert intent.weekday == "fri"
    assert intent.send_time == "15:00"


def test_parse_monthly_schedule_with_month_day():
    intent = parse_query("每月1日9点发送上海充电桩招标信息", today=TODAY)

    assert intent.frequency == "monthly"
    assert intent.month_day == 1
    assert intent.send_time == "09:00"


@pytest.mark.parametrize(
    ("query", "run_date"),
    [
        ("今天9点发送上海充电桩招标信息", date(2026, 5, 18)),
        ("明天9点发送上海充电桩招标信息", date(2026, 5, 19)),
        ("后天9点发送上海充电桩招标信息", date(2026, 5, 20)),
    ],
)
def test_parse_relative_once_schedule_run_dates(query, run_date):
    intent = parse_query(query, today=TODAY)

    assert intent.frequency == "once"
    assert intent.run_date == run_date
    assert intent.send_time == "09:00"


def test_parse_time_only_delivery_as_once_today():
    intent = parse_query("17:01发送给我", today=TODAY)

    assert intent.frequency == "once"
    assert intent.run_date == TODAY
    assert intent.send_time == "17:01"


def test_parse_relative_minutes_later_as_once_schedule(monkeypatch):
    monkeypatch.setattr(nlp, "_current_datetime", lambda: datetime(2026, 5, 18, 10, 5, 20))

    intent = parse_query("现在请你搜索一下河南服务器的一个招标信息吧，然后在1分钟以后给我做一个定时任务回复", today=TODAY)

    assert intent.keyword == "服务器"
    assert intent.region == "河南"
    assert intent.frequency == "once"
    assert intent.run_date == TODAY
    assert intent.send_time == "10:07"


def test_parse_relative_hours_later_crosses_date(monkeypatch):
    monkeypatch.setattr(nlp, "_current_datetime", lambda: datetime(2026, 5, 18, 23, 40, 20))

    intent = parse_query("河南服务器招标信息，1小时后给我做定时任务", today=TODAY)

    assert intent.keyword == "服务器"
    assert intent.region == "河南"
    assert intent.frequency == "once"
    assert intent.run_date == date(2026, 5, 19)
    assert intent.send_time == "00:41"


@pytest.mark.parametrize("query", ["每1分钟发送", "每分钟发送"])
def test_parse_minutely_schedule(query):
    intent = parse_query(query, today=TODAY)

    assert intent.frequency == "minutely"
    assert intent.interval_minutes == 1


def test_query_without_schedule_keeps_schedule_empty():
    intent = parse_query("最近7天广东交换机招标信息都有哪些", today=TODAY)

    assert intent.keyword == "交换机"
    assert intent.region == "广东"
    assert intent.frequency is None
    assert intent.send_time is None
    assert intent.weekday is None
    assert intent.month_day is None
    assert intent.interval_minutes is None
    assert intent.run_date is None


def test_recent_chinese_month_query_does_not_pollute_keyword():
    intent = parse_query("最近三个月上海充电桩招标信息都有哪些", today=TODAY)

    assert intent.keyword == "充电桩"
    assert intent.region == "上海"
    assert intent.start_date == date(2026, 2, 18)
    assert intent.end_date == TODAY
    assert intent.frequency is None
    assert intent.send_time is None


def test_daily_chinese_time_does_not_pollute_keyword():
    intent = parse_query("每天早上九点发送最近1个月安徽服务器招标信息", today=TODAY)

    assert intent.keyword == "服务器"
    assert intent.region == "安徽"
    assert intent.frequency == "daily"
    assert intent.send_time == "09:00"


@pytest.mark.parametrize(
    ("query", "expected"),
    [
        (
            "请帮我查询最近十二个月北京市软件采购公告",
            {
                "keyword": "软件",
                "region": "北京",
                "start_date": date(2025, 5, 18),
                "end_date": TODAY,
                "frequency": None,
                "send_time": None,
            },
        ),
        (
            "请查询2026年4月份上海的充电桩采购公告",
            {
                "keyword": "充电桩",
                "region": "上海",
                "start_date": date(2026, 4, 1),
                "end_date": date(2026, 4, 30),
            },
        ),
        (
            "2026年04月份上海市充电桩招标信息",
            {
                "keyword": "充电桩",
                "region": "上海",
                "start_date": date(2026, 4, 1),
                "end_date": date(2026, 4, 30),
            },
        ),
        (
            "2026年4月15日北京软件招标信息",
            {
                "keyword": "软件",
                "region": "北京",
                "start_date": date(2026, 4, 15),
                "end_date": date(2026, 4, 15),
            },
        ),
        (
            "最近两年山东服务器采购信息",
            {
                "keyword": "服务器",
                "region": "山东",
                "start_date": date(2024, 5, 18),
                "end_date": TODAY,
            },
        ),
        (
            "最近十一周浙江软件招标公告",
            {
                "keyword": "软件",
                "region": "浙江",
                "start_date": date(2026, 3, 2),
                "end_date": TODAY,
            },
        ),
        (
            "最近两个星期杭州软件招标信息",
            {
                "keyword": "软件",
                "region": "杭州",
                "start_date": date(2026, 5, 4),
                "end_date": TODAY,
            },
        ),
        (
            "最近十天广东交换机采购公告",
            {
                "keyword": "交换机",
                "region": "广东",
                "start_date": date(2026, 5, 8),
                "end_date": TODAY,
            },
        ),
        (
            "最近七日深圳市交换机招标信息",
            {
                "keyword": "交换机",
                "region": "深圳",
                "start_date": date(2026, 5, 11),
                "end_date": TODAY,
            },
        ),
        (
            "每天上午十点半推送北京软件招标信息",
            {
                "keyword": "软件",
                "region": "北京",
                "frequency": "daily",
                "send_time": "10:30",
            },
        ),
        (
            "每日09:30发送浙江软件招标信息",
            {
                "keyword": "软件",
                "region": "浙江",
                "frequency": "daily",
                "send_time": "09:30",
            },
        ),
        (
            "每天晚上九点推送深圳交换机采购公告",
            {
                "keyword": "交换机",
                "region": "深圳",
                "frequency": "daily",
                "send_time": "21:00",
            },
        ),
        (
            "最近2周浙江软件招标信息，每周五下午3点发送",
            {
                "keyword": "软件",
                "region": "浙江",
                "start_date": date(2026, 5, 4),
                "frequency": "weekly",
                "weekday": "fri",
                "send_time": "15:00",
            },
        ),
        (
            "最近三周安徽服务器采购公告，每周日晚上8点推送",
            {
                "keyword": "服务器",
                "region": "安徽",
                "start_date": date(2026, 4, 27),
                "frequency": "weekly",
                "weekday": "sun",
                "send_time": "20:00",
            },
        ),
        (
            "苏州软件招标信息每周一上午09:05发送",
            {
                "keyword": "软件",
                "region": "苏州",
                "frequency": "weekly",
                "weekday": "mon",
                "send_time": "09:05",
            },
        ),
        (
            "每月1日9点发送上海充电桩招标信息",
            {
                "keyword": "充电桩",
                "region": "上海",
                "frequency": "monthly",
                "month_day": 1,
                "send_time": "09:00",
            },
        ),
        (
            "每月一号上午9点发送安徽服务器采购公告",
            {
                "keyword": "服务器",
                "region": "安徽",
                "frequency": "monthly",
                "month_day": 1,
                "send_time": "09:00",
            },
        ),
        (
            "每月十二日晚上8点推送广东交换机采购公告",
            {
                "keyword": "交换机",
                "region": "广东",
                "frequency": "monthly",
                "month_day": 12,
                "send_time": "20:00",
            },
        ),
        (
            "2026年4月份上海的充电桩招标信息，今天17:10发送给我",
            {
                "keyword": "充电桩",
                "region": "上海",
                "start_date": date(2026, 4, 1),
                "end_date": date(2026, 4, 30),
                "frequency": "once",
                "run_date": TODAY,
                "send_time": "17:10",
            },
        ),
        (
            "今天下午三点半发送浙江软件招标信息",
            {
                "keyword": "软件",
                "region": "浙江",
                "frequency": "once",
                "run_date": TODAY,
                "send_time": "15:30",
            },
        ),
        (
            "明天上午十一点发送上海充电桩招标信息",
            {
                "keyword": "充电桩",
                "region": "上海",
                "frequency": "once",
                "run_date": date(2026, 5, 19),
                "send_time": "11:00",
            },
        ),
        (
            "后天中午12点推送广东交换机公告",
            {
                "keyword": "交换机",
                "region": "广东",
                "frequency": "once",
                "run_date": date(2026, 5, 20),
                "send_time": "12:00",
            },
        ),
        (
            "最近7天广东交换机招标信息，每分钟发送给我",
            {
                "keyword": "交换机",
                "region": "广东",
                "frequency": "minutely",
                "interval_minutes": 1,
            },
        ),
        (
            "最近十一天安徽服务器招标公告，每1分钟推送一次",
            {
                "keyword": "服务器",
                "region": "安徽",
                "start_date": date(2026, 5, 7),
                "frequency": "minutely",
                "interval_minutes": 1,
            },
        ),
        (
            "最近十二个月上海充电桩信息每2分钟发送",
            {
                "keyword": "充电桩",
                "region": "上海",
                "start_date": date(2025, 5, 18),
                "frequency": "minutely",
                "interval_minutes": 2,
            },
        ),
        (
            "帮我查一下最近1个月安徽省区域内的服务器招标信息都有哪些。",
            {
                "keyword": "服务器",
                "region": "安徽",
                "start_date": date(2026, 4, 18),
                "end_date": TODAY,
            },
        ),
        (
            "关于最近3个月上海区域内的充电桩采购项目，帮我汇总",
            {
                "keyword": "充电桩",
                "region": "上海",
                "start_date": date(2026, 2, 18),
                "end_date": TODAY,
            },
        ),
        (
            "请找一下最近5天浦东新区软件采购公告",
            {
                "keyword": "软件",
                "region": "浦东新区",
                "start_date": date(2026, 5, 13),
                "end_date": TODAY,
            },
        ),
        (
            "最近一月河南招投标信息都有哪些",
            {
                "keyword": "招投标",
                "region": "河南",
                "start_date": date(2026, 4, 18),
                "end_date": TODAY,
            },
        ),
        (
            "最近2个月南京信息化平台招标信息",
            {
                "keyword": "信息化平台",
                "region": "南京",
                "start_date": date(2026, 3, 18),
                "end_date": TODAY,
            },
        ),
        (
            "最近三个月上海充电桩招标信息都有哪些",
            {
                "keyword": "充电桩",
                "region": "上海",
                "start_date": date(2026, 2, 18),
                "end_date": TODAY,
                "frequency": None,
                "send_time": None,
            },
        ),
    ],
)
def test_parse_expanded_natural_language_contract(query, expected):
    intent = parse_query(query, today=TODAY)

    for field, value in expected.items():
        assert getattr(intent, field) == value


@pytest.mark.parametrize(
    ("query", "expected"),
    [
        (
            "最近三个月上海充电桩招标信息都有哪些",
            {"keyword": "充电桩", "region": "上海", "start_date": date(2026, 2, 18), "end_date": TODAY, "frequency": None, "send_time": None},
        ),
        (
            "最近2周浙江软件招标信息，每周五下午3点发送",
            {"keyword": "软件", "region": "浙江", "start_date": date(2026, 5, 4), "frequency": "weekly", "weekday": "fri", "send_time": "15:00"},
        ),
        (
            "每天早上九点发送最近1个月安徽服务器招标信息",
            {"keyword": "服务器", "region": "安徽", "frequency": "daily", "send_time": "09:00"},
        ),
        (
            "最近7天广东交换机招标信息都有哪些",
            {"keyword": "交换机", "region": "广东", "start_date": date(2026, 5, 11), "frequency": None, "send_time": None},
        ),
        (
            "2026年4月份上海的充电桩招标信息，今天17:10发送给我",
            {"keyword": "充电桩", "region": "上海", "start_date": date(2026, 4, 1), "end_date": date(2026, 4, 30), "frequency": "once", "run_date": TODAY, "send_time": "17:10"},
        ),
        ("最近十一天广东交换机招标公告", {"keyword": "交换机", "region": "广东", "start_date": date(2026, 5, 7)}),
        ("最近十二个月北京软件采购公告", {"keyword": "软件", "region": "北京", "start_date": date(2025, 5, 18)}),
        ("最近两年江苏服务器采购公告", {"keyword": "服务器", "region": "江苏", "start_date": date(2024, 5, 18)}),
        ("最近4周北京充电桩公告", {"keyword": "充电桩", "region": "北京", "start_date": date(2026, 4, 20)}),
        ("最近2星期浙江软件公告", {"keyword": "软件", "region": "浙江", "start_date": date(2026, 5, 4)}),
        ("2026年4月份北京充电桩相关的招标信息都有哪些", {"keyword": "充电桩", "region": "北京", "start_date": date(2026, 4, 1), "end_date": date(2026, 4, 30)}),
        ("2026年5月20日上海充电桩招标信息", {"keyword": "充电桩", "region": "上海", "start_date": date(2026, 5, 20), "end_date": date(2026, 5, 20)}),
        ("每天9点发送上海充电桩招标信息", {"keyword": "充电桩", "region": "上海", "frequency": "daily", "send_time": "09:00"}),
        ("每日09:30发送浙江软件招标信息", {"keyword": "软件", "region": "浙江", "frequency": "daily", "send_time": "09:30"}),
        ("每天九点半发送广东交换机招标信息", {"keyword": "交换机", "region": "广东", "frequency": "daily", "send_time": "09:30"}),
        ("每天上午九点三十分发送浙江软件公告", {"keyword": "软件", "region": "浙江", "frequency": "daily", "send_time": "09:30"}),
        ("每天下午3点发送安徽服务器公告", {"keyword": "服务器", "region": "安徽", "frequency": "daily", "send_time": "15:00"}),
        ("每天晚上八点发送北京软件信息", {"keyword": "软件", "region": "北京", "frequency": "daily", "send_time": "20:00"}),
        ("每天中午12点发送上海充电桩信息", {"keyword": "充电桩", "region": "上海", "frequency": "daily", "send_time": "12:00"}),
        ("每周五下午3点发送浙江软件招标信息", {"keyword": "软件", "region": "浙江", "frequency": "weekly", "weekday": "fri", "send_time": "15:00"}),
        ("每周星期五下午3点发送浙江软件招标信息", {"keyword": "软件", "region": "浙江", "frequency": "weekly", "weekday": "fri", "send_time": "15:00"}),
        ("每星期五下午3点发送浙江软件招标信息", {"keyword": "软件", "region": "浙江", "frequency": "weekly", "weekday": "fri", "send_time": "15:00"}),
        ("每周日下午三点半发送最近2周浙江软件招标信息", {"keyword": "软件", "region": "浙江", "frequency": "weekly", "weekday": "sun", "send_time": "15:30"}),
        ("每周1上午9点发送广东交换机公告", {"keyword": "交换机", "region": "广东", "frequency": "weekly", "weekday": "mon", "send_time": "09:00"}),
        ("每周天晚上8点发送北京软件公告", {"keyword": "软件", "region": "北京", "frequency": "weekly", "weekday": "sun", "send_time": "20:00"}),
        ("每月1日9点发送上海充电桩招标信息", {"keyword": "充电桩", "region": "上海", "frequency": "monthly", "month_day": 1, "send_time": "09:00"}),
        ("每月一号上午9点发送最近三个月上海充电桩公告", {"keyword": "充电桩", "region": "上海", "frequency": "monthly", "month_day": 1, "send_time": "09:00"}),
        ("每月十二日上午10点发送安徽服务器公告", {"keyword": "服务器", "region": "安徽", "frequency": "monthly", "month_day": 12, "send_time": "10:00"}),
        ("每1分钟发送广东交换机信息", {"keyword": "交换机", "region": "广东", "frequency": "minutely", "interval_minutes": 1}),
        ("每分钟发送广东交换机信息", {"keyword": "交换机", "region": "广东", "frequency": "minutely", "interval_minutes": 1}),
        ("每2分钟发送浙江软件信息", {"keyword": "软件", "region": "浙江", "frequency": "minutely", "interval_minutes": 2}),
        ("今天9点发送上海充电桩招标信息", {"keyword": "充电桩", "region": "上海", "frequency": "once", "run_date": TODAY, "send_time": "09:00"}),
        ("明天17:10发送浙江软件信息", {"keyword": "软件", "region": "浙江", "frequency": "once", "run_date": date(2026, 5, 19), "send_time": "17:10"}),
        ("后天上午九点发送安徽服务器公告", {"keyword": "服务器", "region": "安徽", "frequency": "once", "run_date": date(2026, 5, 20), "send_time": "09:00"}),
        ("上海充电桩招标信息17:01发送给我", {"keyword": "充电桩", "region": "上海", "frequency": "once", "run_date": TODAY, "send_time": "17:01"}),
        ("请查询最近三个月上海充电桩招投标公告", {"keyword": "充电桩", "region": "上海", "start_date": date(2026, 2, 18)}),
        ("请问最近1个月安徽服务器采购项目公告有哪些", {"keyword": "服务器", "region": "安徽", "start_date": date(2026, 4, 18)}),
        ("帮我汇总最近1个月浙江软件信息", {"keyword": "软件", "region": "浙江", "start_date": date(2026, 4, 18)}),
        ("最近1个月上海市充电桩招标", {"keyword": "充电桩", "region": "上海"}),
        ("最近1个月安徽省服务器招标", {"keyword": "服务器", "region": "安徽"}),
        ("最近1个月杭州市软件招标", {"keyword": "软件", "region": "杭州", "province": "浙江", "city": "杭州"}),
        ("最近1个月浦东新区软件采购", {"keyword": "软件", "region": "浦东新区", "province": "上海", "city": "上海", "district": "浦东新区"}),
        ("最近1个月深圳交换机公告", {"keyword": "交换机", "region": "深圳", "province": "广东", "city": "深圳"}),
        ("每周六上午十点发送最近2周浙江软件招标信息", {"keyword": "软件", "region": "浙江", "frequency": "weekly", "weekday": "sat", "send_time": "10:00"}),
        ("最近2星期浙江软件招标信息每周三上午十一点发送", {"keyword": "软件", "region": "浙江", "start_date": date(2026, 5, 4), "frequency": "weekly", "weekday": "wed", "send_time": "11:00"}),
        ("最近十天重庆服务器采购信息都有哪些", {"keyword": "服务器", "region": "重庆", "start_date": date(2026, 5, 8)}),
        ("最近三个月上海充电桩招投标公告", {"keyword": "充电桩", "region": "上海", "start_date": date(2026, 2, 18)}),
        ("每天9点整发送安徽服务器信息", {"keyword": "服务器", "region": "安徽", "frequency": "daily", "send_time": "09:00"}),
        ("5月20日9点发送上海充电桩招标信息", {"keyword": "充电桩", "region": "上海", "frequency": "once", "run_date": date(2026, 5, 20), "send_time": "09:00"}),
        ("2026年5月20日9点发送上海充电桩招标信息", {"keyword": "充电桩", "region": "上海", "start_date": date(2026, 5, 20), "end_date": date(2026, 5, 20), "frequency": "once", "run_date": date(2026, 5, 20), "send_time": "09:00"}),
    ],
)
def test_parse_accuracy_corpus(query, expected):
    intent = parse_query(query, today=TODAY)

    for field, value in expected.items():
        assert getattr(intent, field) == value
