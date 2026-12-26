# 从已加载的 Activity_UI 公共配置提取固定时间活动，不执行资格判断、网络或领取方法。


def _activity_calendar_time(value):
    """value 为年|月|日|小时|分钟文本；返回北京时间日期和时刻，非法值抛错。"""
    import datetime

    parts = value.split('|')
    if len(parts) != 5 or not all(part.isdigit() for part in parts):
        raise ValueError('invalid activity calendar time')
    parsed = datetime.datetime(*[int(part) for part in parts])
    return parsed.strftime('%Y-%m-%d'), parsed.strftime('%H:%M')


def read_activity_calendar():
    """无参数；读取完整公开配置中的 calendar_show 固定时间条目，返回基础 JSON 列表。"""
    import sys

    mapping_types = ('dict', 'taggeddict', 'bindict', 'BindictProxy')
    mod = sys.modules.get('com.data.cdata.Activity_UI')
    table = getattr(mod, 'data', None) if mod is not None else None
    if type(table).__name__ not in mapping_types:
        raise ValueError('Activity_UI public calendar is not loaded')
    # 使用 UTF-8 字节解码构造 unicode“活动总览”，彻底消除 Py2.7 裸 \u 字面量乱码。
    overview_category = b'\xe6\xb4\xbb\xe5\x8a\xa8\xe6\x80\xbb\xe8\xa7\x88'.decode('utf-8')
    rows = []
    for key, value in list(table.items()):
        if type(value).__name__ not in mapping_types:
            raise TypeError('invalid Activity_UI row')
        if _safe_key_text(value.get('calendar_show')) != '1':
            continue
        raw_title = value.get('ActivityNameForCalendar')
        if not isinstance(raw_title, string_types + (bytes,)):
            continue
        title = _decode_text_safe(raw_title).strip()
        if not title:
            continue
        raw_start = value.get('StartTime')
        raw_end = value.get('EndTime')
        if not isinstance(raw_start, string_types + (bytes,)) or not isinstance(
            raw_end, string_types + (bytes,)
        ):
            raise ValueError('activity calendar times are missing')
        start_date, start_time = _activity_calendar_time(_decode_text_safe(raw_start))
        end_date, end_time = _activity_calendar_time(_decode_text_safe(raw_end))
        if (start_date, start_time) > (end_date, end_time):
            raise ValueError('activity calendar end precedes start')
        rows.append(
            {
                'id': _safe_key_text(key),
                'title': title,
                'category': overview_category,
                'start': start_date,
                'end': end_date,
                'startTime': start_time,
                'endTime': end_time,
            }
        )
    return sorted(rows, key=lambda row: (row['start'], row['end'], row['id']))
