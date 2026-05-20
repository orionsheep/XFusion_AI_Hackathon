from __future__ import annotations

from calendar import monthrange
from datetime import date, datetime, timedelta
import re

from .models import QueryIntent, normalize_space


CHINESE_NUMBER_CHARS = "零〇一二两三四五六七八九十"
NUMBER_PATTERN = rf"\d+|[{CHINESE_NUMBER_CHARS}]+"

PROVINCES = [
    "内蒙古",
    "黑龙江",
    "广西",
    "宁夏",
    "新疆",
    "西藏",
    "北京",
    "上海",
    "天津",
    "重庆",
    "河北",
    "山西",
    "辽宁",
    "吉林",
    "江苏",
    "浙江",
    "安徽",
    "福建",
    "江西",
    "山东",
    "河南",
    "湖北",
    "湖南",
    "广东",
    "海南",
    "四川",
    "贵州",
    "云南",
    "陕西",
    "甘肃",
    "青海",
    "台湾",
    "香港",
    "澳门",
]

PROVINCE_ALIASES = {
    **{province: province for province in PROVINCES},
    "内蒙古自治区": "内蒙古",
    "广西壮族自治区": "广西",
    "宁夏回族自治区": "宁夏",
    "新疆维吾尔自治区": "新疆",
    "西藏自治区": "西藏",
    "北京市": "北京",
    "上海市": "上海",
    "天津市": "天津",
    "重庆市": "重庆",
}

CITY_TO_PROVINCE = {
    "广州": "广东",
    "深圳": "广东",
    "佛山": "广东",
    "东莞": "广东",
    "珠海": "广东",
    "南京": "江苏",
    "苏州": "江苏",
    "无锡": "江苏",
    "常州": "江苏",
    "南通": "江苏",
    "徐州": "江苏",
    "杭州": "浙江",
    "宁波": "浙江",
    "温州": "浙江",
    "绍兴": "浙江",
    "嘉兴": "浙江",
    "合肥": "安徽",
    "芜湖": "安徽",
    "蚌埠": "安徽",
    "阜阳": "安徽",
    "安庆": "安徽",
    "郑州": "河南",
    "洛阳": "河南",
    "开封": "河南",
    "驻马店": "河南",
    "武汉": "湖北",
    "宜昌": "湖北",
    "长沙": "湖南",
    "株洲": "湖南",
    "成都": "四川",
    "绵阳": "四川",
    "西安": "陕西",
    "咸阳": "陕西",
    "济南": "山东",
    "青岛": "山东",
    "烟台": "山东",
    "石家庄": "河北",
    "唐山": "河北",
    "太原": "山西",
    "沈阳": "辽宁",
    "大连": "辽宁",
    "长春": "吉林",
    "哈尔滨": "黑龙江",
    "福州": "福建",
    "厦门": "福建",
    "南昌": "江西",
    "南宁": "广西",
    "海口": "海南",
    "贵阳": "贵州",
    "昆明": "云南",
    "兰州": "甘肃",
    "西宁": "青海",
    "银川": "宁夏",
    "乌鲁木齐": "新疆",
    "拉萨": "西藏",
    "呼和浩特": "内蒙古",
}

DISTRICT_TO_PARENT = {
    "浦东新区": ("上海", "上海"),
    "黄浦区": ("上海", "上海"),
    "徐汇区": ("上海", "上海"),
    "静安区": ("上海", "上海"),
    "闵行区": ("上海", "上海"),
    "朝阳区": ("北京", "北京"),
    "海淀区": ("北京", "北京"),
    "西城区": ("北京", "北京"),
    "东城区": ("北京", "北京"),
    "丰台区": ("北京", "北京"),
    "南山区": ("广东", "深圳"),
    "福田区": ("广东", "深圳"),
    "宝安区": ("广东", "深圳"),
    "龙岗区": ("广东", "深圳"),
    "姑苏区": ("江苏", "苏州"),
    "吴中区": ("江苏", "苏州"),
    "虎丘区": ("江苏", "苏州"),
    "余杭区": ("浙江", "杭州"),
    "西湖区": ("浙江", "杭州"),
    "滨江区": ("浙江", "杭州"),
    "汝南县": ("河南", "驻马店"),
}

REGIONS = sorted(
    set(PROVINCE_ALIASES) | set(CITY_TO_PROVINCE) | set(DISTRICT_TO_PARENT),
    key=len,
    reverse=True,
)

FILLER_PATTERNS = [
    rf"最近\s*(?:{NUMBER_PATTERN})\s*(?:个)?(?:月|天|日|年|周|星期)",
    r"\d{4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*[日号]?",
    rf"\d{{1,2}}\s*月\s*(?:{NUMBER_PATTERN})\s*[日号]",
    r"\d{4}\s*年\s*\d{1,2}\s*月份?",
    rf"(?<!每)(?:在)?\s*(?:{NUMBER_PATTERN})\s*(?:分钟|小时|天)\s*(?:以?后|之后|后)",
    r"(?:今天|明天|后天)",
    r"(?:现在|目前)",
    rf"每\s*(?:天|日|(?:周|星期)\s*(?:星期|周)?[一二三四五六日天1-7]?|月\s*(?:{NUMBER_PATTERN})?\s*[日号]?|(?:{NUMBER_PATTERN})?\s*分钟)",
    rf"(?:早上|上午|中午|下午|晚上)?\s*(?:{NUMBER_PATTERN})\s*(?::|：|点|时)\s*(?:半|整|(?:{NUMBER_PATTERN})\s*分?)?",
    r"(?:发送给我|推送给我|发给我|发送一次|推送一次|发送|推送)",
    r"请汇总后",
    r"(?:请你|请问|请)",
    r"查一下",
    r"找一下",
    r"搜索一下",
    r"搜索",
    r"区域内的?",
    r"范围内的?",
    r"相关的?",
    r"都有哪些",
    r"有哪些",
    r"信息(?!化)",
    r"公告",
    r"项目",
    r"招投标",
    r"招标",
    r"采购",
    r"查询",
    r"汇总",
    r"帮我",
    r"给我",
    r"定时任务",
    r"回复",
    r"一个",
    r"一下",
    r"吧",
    r"做",
]

GENERIC_TENDER_KEYWORDS = ("招投标", "招标", "采购", "中标", "成交")


def parse_query(query: str, today: date | None = None) -> QueryIntent:
    today = today or date.today()
    clean_query = normalize_space(query)
    province, city, district, region = _parse_region_detail(clean_query)
    start_date, end_date = _parse_date_range(clean_query, today)
    relative_run_at = _parse_relative_run_at(clean_query)
    send_time = _parse_send_time(clean_query) or (relative_run_at.strftime("%H:%M") if relative_run_at else None)
    frequency = _parse_frequency(clean_query, send_time)
    weekday = _parse_weekday(clean_query) if frequency == "weekly" else None
    month_day = _parse_month_day(clean_query) if frequency == "monthly" else None
    interval_minutes = _parse_interval_minutes(clean_query) if frequency == "minutely" else None
    run_date = relative_run_at.date() if frequency == "once" and relative_run_at else (_parse_run_date(clean_query, today) if frequency == "once" else None)
    keyword = _parse_keyword(clean_query, province=province, city=city, district=district, region=region)
    return QueryIntent(
        raw_query=clean_query,
        keyword=keyword,
        region=region,
        start_date=start_date,
        end_date=end_date,
        frequency=frequency,
        send_time=send_time,
        weekday=weekday,
        month_day=month_day,
        interval_minutes=interval_minutes,
        run_date=run_date,
        province=province,
        city=city,
        district=district,
    )


def _parse_region(query: str) -> str | None:
    return _parse_region_detail(query)[3]


def _parse_region_detail(query: str) -> tuple[str | None, str | None, str | None, str | None]:
    for district, (province, city) in sorted(DISTRICT_TO_PARENT.items(), key=lambda item: len(item[0]), reverse=True):
        if district in query:
            return province, city, district, district

    for city, province in sorted(CITY_TO_PROVINCE.items(), key=lambda item: len(item[0]), reverse=True):
        if city in query:
            return province, city, None, city

    for alias, province in sorted(PROVINCE_ALIASES.items(), key=lambda item: len(item[0]), reverse=True):
        if alias in query:
            return province, province if province in {"北京", "上海", "天津", "重庆"} else None, None, province

    return None, None, None, None


def _parse_date_range(query: str, today: date) -> tuple[date, date]:
    recent = re.search(rf"最近\s*({NUMBER_PATTERN})\s*(?:个)?(月|天|日|年|周|星期)", query)
    if recent:
        amount = _parse_number(recent.group(1))
        unit = recent.group(2)
        if unit == "月":
            return _add_months(today, -amount), today
        if unit == "年":
            return _add_months(today, -12 * amount), today
        if unit in {"周", "星期"}:
            return today - timedelta(days=7 * amount), today
        return today - timedelta(days=amount), today

    single_day = re.search(r"(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?", query)
    if single_day:
        parsed = date(int(single_day.group(1)), int(single_day.group(2)), int(single_day.group(3)))
        return parsed, parsed

    month = re.search(r"(\d{4})\s*年\s*(\d{1,2})\s*月份?", query)
    if month:
        year = int(month.group(1))
        month_num = int(month.group(2))
        return date(year, month_num, 1), date(year, month_num, monthrange(year, month_num)[1])

    return today - timedelta(days=30), today


def _add_months(value: date, months: int) -> date:
    month_index = value.month - 1 + months
    year = value.year + month_index // 12
    month = month_index % 12 + 1
    day = min(value.day, monthrange(year, month)[1])
    return date(year, month, day)


def _parse_frequency(query: str, send_time: str | None = None) -> str | None:
    if _parse_interval_minutes(query):
        return "minutely"
    if re.search(r"每天|每日", query):
        return "daily"
    if re.search(r"每\s*(?:周|星期)", query):
        return "weekly"
    if "每月" in query:
        return "monthly"
    if send_time:
        return "once"
    return None


def _parse_send_time(query: str) -> str | None:
    match = re.search(
        rf"(上午|下午|晚上|早上|中午)?\s*({NUMBER_PATTERN})\s*(?:(?::|：)\s*({NUMBER_PATTERN})|[点时]\s*(半|整|{NUMBER_PATTERN})?\s*(?:分)?)",
        query,
    )
    if not match:
        return None
    meridiem, hour_text, colon_minute_text, point_minute_text = match.groups()
    hour = _parse_number(hour_text)
    if point_minute_text == "半":
        minute = 30
    elif point_minute_text == "整":
        minute = 0
    else:
        minute = _parse_number(colon_minute_text or point_minute_text or "0")
    if meridiem in {"下午", "晚上"} and hour < 12:
        hour += 12
    if meridiem == "中午" and hour < 11:
        hour += 12
    if not 0 <= hour <= 23 or not 0 <= minute <= 59:
        return None
    return f"{hour:02d}:{minute:02d}"


def _parse_weekday(query: str) -> str | None:
    match = re.search(r"每\s*(?:周|星期)\s*(?:星期|周)?([一二三四五六日天1-7])", query)
    if not match:
        return None
    return {
        "一": "mon",
        "1": "mon",
        "二": "tue",
        "2": "tue",
        "三": "wed",
        "3": "wed",
        "四": "thu",
        "4": "thu",
        "五": "fri",
        "5": "fri",
        "六": "sat",
        "6": "sat",
        "日": "sun",
        "天": "sun",
        "7": "sun",
    }[match.group(1)]


def _parse_month_day(query: str) -> int | None:
    match = re.search(rf"每月\s*({NUMBER_PATTERN})\s*[日号]", query)
    if not match:
        return None
    day = _parse_number(match.group(1))
    if 1 <= day <= 31:
        return day
    return None


def _parse_interval_minutes(query: str) -> int | None:
    match = re.search(rf"每\s*({NUMBER_PATTERN})?\s*分钟", query)
    if not match:
        return None
    amount = _parse_number(match.group(1) or "1")
    if amount > 0:
        return amount
    return None


def _parse_relative_run_at(query: str) -> datetime | None:
    match = re.search(rf"(?<!每)(?:在)?\s*({NUMBER_PATTERN})\s*(分钟|小时|天)\s*(?:以?后|之后|后)", query)
    if not match:
        return None
    amount = _parse_number(match.group(1))
    if amount <= 0:
        return None
    unit = match.group(2)
    if unit == "分钟":
        delta = timedelta(minutes=amount)
    elif unit == "小时":
        delta = timedelta(hours=amount)
    else:
        delta = timedelta(days=amount)
    target = _current_datetime() + delta
    if target.second or target.microsecond:
        target = target.replace(second=0, microsecond=0) + timedelta(minutes=1)
    return target


def _current_datetime() -> datetime:
    return datetime.now()


def _parse_run_date(query: str, today: date) -> date:
    if "后天" in query:
        return today + timedelta(days=2)
    if "明天" in query:
        return today + timedelta(days=1)
    if "今天" in query:
        return today
    single_day = re.search(r"(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?", query)
    if single_day:
        return date(int(single_day.group(1)), int(single_day.group(2)), int(single_day.group(3)))
    month_day = re.search(rf"(?<!每)(\d{{1,2}})\s*月\s*({NUMBER_PATTERN})\s*[日号]", query)
    if month_day:
        return date(today.year, int(month_day.group(1)), _parse_number(month_day.group(2)))
    return today


def _parse_number(text: str) -> int:
    if text.isdigit():
        return int(text)
    if text in {"零", "〇"}:
        return 0
    digits = {"一": 1, "二": 2, "两": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9}
    if text in digits:
        return digits[text]
    if "十" in text:
        left, _, right = text.partition("十")
        tens = digits.get(left, 1) if left else 1
        ones = digits.get(right, 0) if right else 0
        return tens * 10 + ones
    return 0


def _parse_keyword(
    query: str,
    *,
    province: str | None = None,
    city: str | None = None,
    district: str | None = None,
    region: str | None = None,
) -> str:
    text = query
    for value in _location_terms(province, city, district, region):
        text = re.sub(re.escape(value) + r"(?:省|市|自治区|特别行政区)?", "", text)
    generic_keyword = _parse_generic_tender_keyword(text)
    for pattern in FILLER_PATTERNS:
        text = re.sub(pattern, "", text)
    text = re.sub(r"(?:我)?(?:现在|目前)?在", "", text)
    text = re.sub(r"(?:然后|并且|同时|想要|想|要|准备|计划|需要|希望|打算)", "", text)
    text = re.sub(r"(?:一些|一批|若干|相关|有关)", "", text)
    text = re.sub(r"[{}，。！？、,.!?;；:\s]+", "", text)
    text = re.sub(r"^(?:的|内|关于)+|(?:的|相关)+$", "", text)
    return text or generic_keyword or query


def _location_terms(*values: str | None) -> list[str]:
    terms: list[str] = []
    for value in values:
        if not value:
            continue
        terms.append(value)
        if value in PROVINCE_ALIASES:
            terms.extend(alias for alias, canonical in PROVINCE_ALIASES.items() if canonical == value)
    return sorted(set(terms), key=len, reverse=True)


def _parse_generic_tender_keyword(text: str) -> str:
    if "采购" in text and "招标" not in text and "招投标" not in text:
        return "采购"
    if "招投标" in text:
        return "招投标"
    if "招标" in text:
        return "招标"
    for keyword in GENERIC_TENDER_KEYWORDS[2:]:
        if keyword in text:
            return keyword
    return ""
