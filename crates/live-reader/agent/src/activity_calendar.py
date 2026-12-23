# 从已加载的 Activity_UI 公共配置提取固定时间活动，不执行资格判断、网络或领取方法。
# 由 Rust 在 probe.py 之前嵌入，返回 activity_calendar；缺失模块或损坏行由分类边界报告。


def _activity_calendar_time(value):
    """value 为年|月|日|小时|分钟文本；返回北京时间日期和时刻，非法值抛错。"""
    import datetime

    # parts 与 parsed 通过标准日期构造验证闰年、分钟和日历边界。
    parts = value.split('|')
    if len(parts) != 5 or not all(part.isdigit() for part in parts):
        raise ValueError('invalid activity calendar time')
    parsed = datetime.datetime(*[int(part) for part in parts])
    return parsed.strftime('%Y-%m-%d'), parsed.strftime('%H:%M')


def read_activity_calendar():
    """无参数；读取完整公开配置中的 calendar_show 固定时间条目，返回基础 JSON 列表。"""
    import sys

    # mapping_types 是实机已核实的映射代理；不导入或实例化游戏配置模块。
    mapping_types = ('dict', 'taggeddict', 'bindict', 'BindictProxy')
    table = getattr(sys.modules.get('com.data.cdata.Activity_UI'), 'data', None)
    if type(table).__name__ not in mapping_types:
        raise ValueError('Activity_UI public calendar is not loaded')
    # rows 按实际映射完整读取，不设预览截断。
    rows = []
    for key, value in table.items():
        if type(value).__name__ not in mapping_types:
            raise TypeError('invalid Activity_UI row')
        if str(value.get('calendar_show')) != '1':
            continue
        # title、start、end 仅保留已核实字段，未知类别不凭 ActivityType 猜测。
        title = value.get('ActivityNameForCalendar')
        if not isinstance(title, string_types) or not title.strip():
            continue
        start = value.get('StartTime')
        end = value.get('EndTime')
        if not isinstance(start, string_types) or not isinstance(end, string_types):
            raise ValueError('activity calendar times are missing')
        start_date, start_time = _activity_calendar_time(start)
        end_date, end_time = _activity_calendar_time(end)
        if (start_date, start_time) > (end_date, end_time):
            raise ValueError('activity calendar end precedes start')
        rows.append(
            {
                'id': str(key),
                'title': title.strip(),
                'category': '\u6d3b\u52a8\u603b\u89c8',
                'start': start_date,
                'end': end_date,
                'startTime': start_time,
                'endTime': end_time,
            }
        )
    return sorted(rows, key=lambda row: (row['start'], row['end'], row['id']))
