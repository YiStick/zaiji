# -*- coding: utf-8 -*-
# 虚拟定位的坐标值工具：数字校验、两元组读取、顺序判断与比较，不访问游戏模块和文件。
# 由 lib.rs 的 concat! 排在 location.py 之前；只用 Python 2.7 与 3 共有的内置能力，无第三方依赖。
# 提供 number_types 供 location.py 校验请求坐标。
try:
    number_types = (int, long, float)
except NameError:
    number_types = (int, float)


# 请求未指明经纬度顺序、现值也无法判断时使用的默认顺序。
DEFAULT_ORDER = 'lat_lng'


def is_finite(value):
    # 游戏 Python 2.7 没有 math.isfinite。
    return value == value and abs(value) != float('inf')


def is_number(value):
    return isinstance(value, number_types) and not isinstance(value, bool)


def read_pair(value):
    # None 表示尚无定位；只接受两个有限数字的 tuple 或 list，其他格式明确拒绝。
    if value is None:
        return None
    if type(value).__name__ not in ('tuple', 'list') or len(value) != 2:
        raise ValueError('格式不是两个数字的 tuple/list：' + repr(value))
    if not all(is_number(item) and is_finite(item) for item in value):
        raise ValueError('含非数字或非有限数字：' + repr(value))
    return {'kind': type(value).__name__, 'values': [float(value[0]), float(value[1])]}


def detect_order(pair, default):
    # 经度绝对值可超过 90，借此从现值判断顺序；无法判断时使用请求默认值。
    if pair is not None:
        first, second = pair['values']
        if abs(first) > 90 and abs(second) <= 90:
            return 'lng_lat'
        if abs(second) > 90 and abs(first) <= 90:
            return 'lat_lng'
    return default


def build_pair(current, lat, lng, default_order):
    # 按现值的容器类型与顺序生成新值；现值为空时使用 tuple。
    order = detect_order(current, default_order)
    values = [lat, lng] if order == 'lat_lng' else [lng, lat]
    kind = current['kind'] if current is not None else 'tuple'
    return {'kind': kind, 'values': values}


def to_game_value(pair):
    if pair is None:
        return None
    return tuple(pair['values']) if pair['kind'] == 'tuple' else list(pair['values'])


def to_lat_lng(pair):
    # 把坐标记录统一转为 [纬度, 经度]，供游戏 sync_self_pos 上报使用；无坐标返回 None。
    if pair is None:
        return None
    order = detect_order(pair, DEFAULT_ORDER)
    first, second = pair['values']
    return [first, second] if order == 'lat_lng' else [second, first]


def same_pair(left, right):
    if left is None or right is None:
        return left is None and right is None
    return left['kind'] == right['kind'] and all(
        abs(a - b) < 1e-9 for a, b in zip(left['values'], right['values'])
    )


def valid_coordinate(request):
    # 返回 (纬度, 经度) 浮点数；缺失、非有限数字、布尔值或越界时返回 None。
    lat, lng = request.get('lat'), request.get('lng')
    if not (is_number(lat) and is_number(lng) and is_finite(lat) and is_finite(lng)):
        return None
    if abs(lat) > 90 or abs(lng) > 180:
        return None
    return float(lat), float(lng)


def valid_restore_pair(pair):
    # 校验 restore 回退传入的单条坐标记录结构与经纬度合法范围，拒绝畸形或越界数值。
    if pair is None:
        return True
    if not isinstance(pair, dict) or pair.get('kind') not in ('tuple', 'list'):
        return False
    vals = pair.get('values')
    if not isinstance(vals, (list, tuple)) or len(vals) != 2:
        return False
    a, b = vals
    if not (is_number(a) and is_number(b) and is_finite(a) and is_finite(b)):
        return False
    return (abs(a) <= 90 and abs(b) <= 180) or (abs(a) <= 180 and abs(b) <= 90)


def matches_target(current, errors, target, default_order=DEFAULT_ORDER):
    # 游戏内当前定位是否仍等于最后一次写入；格式有误或没有目标时一律视为不匹配。
    if not target or errors:
        return False
    return all(
        same_pair(current[name], build_pair(current[name], target[0], target[1], default_order))
        for name in current
    )
