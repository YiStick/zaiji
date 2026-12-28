# -*- coding: utf-8 -*-
# 虚拟定位的坐标值工具与严格 JSON 原子写盘辅助：只用 Python 2.7 与 3 共有的内置能力。
import json
import os

try:
    import thread as _loc_thread
except ImportError:
    import _thread as _loc_thread

try:
    number_types = (int, long, float)
    _loc_text_types = (basestring,)
except NameError:
    number_types = (int, float)
    _loc_text_types = (str,)

DEFAULT_ORDER = 'lat_lng'


def is_finite(value):
    return value == value and abs(value) != float('inf')


def is_number(value):
    return isinstance(value, number_types) and not isinstance(value, bool)


def read_pair(value):
    if value is None:
        return None
    if type(value).__name__ not in ('tuple', 'list') or len(value) != 2:
        raise ValueError('格式不是两个数字的 tuple/list：' + repr(value))
    if not all(is_number(item) and is_finite(item) for item in value):
        raise ValueError('含非数字或非有限数字：' + repr(value))
    return {'kind': type(value).__name__, 'values': [float(value[0]), float(value[1])]}


def detect_order(pair, default):
    if pair is not None:
        first, second = pair['values']
        if abs(first) > 90 and abs(second) <= 90:
            return 'lng_lat'
        if abs(second) > 90 and abs(first) <= 90:
            return 'lat_lng'
    return default


def build_pair(current, lat, lng, default_order):
    order = detect_order(current, default_order)
    values = [lat, lng] if order == 'lat_lng' else [lng, lat]
    kind = current['kind'] if current is not None else 'tuple'
    return {'kind': kind, 'values': values}


def to_game_value(pair):
    if pair is None:
        return None
    return tuple(pair['values']) if pair['kind'] == 'tuple' else list(pair['values'])


def to_lat_lng(pair):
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
    lat, lng = request.get('lat'), request.get('lng')
    if not (is_number(lat) and is_number(lng) and is_finite(lat) and is_finite(lng)):
        return None
    if abs(lat) > 90 or abs(lng) > 180:
        return None
    return float(lat), float(lng)


def valid_restore_pair(pair):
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
    if not target or errors:
        return False
    return all(
        same_pair(current[name], build_pair(current[name], target[0], target[1], default_order))
        for name in current
    )


def _decode_loc_bytes(val):
    for enc in ('utf-8', 'gbk'):
        try:
            return val.decode(enc)
        except Exception:
            pass
    return val.decode('utf-8', 'replace')


def _sanitize_loc_tree(obj, depth=0):
    if depth > 24 or obj is None or isinstance(obj, bool):
        return obj if depth <= 24 else None
    if isinstance(obj, float):
        return obj if is_finite(obj) else None
    if is_number(obj):
        return obj
    if isinstance(obj, bytes):
        return _decode_loc_bytes(obj)
    if isinstance(obj, _loc_text_types):
        return obj
    if isinstance(obj, (list, tuple)):
        return [_sanitize_loc_tree(v, depth + 1) for v in list(obj)]
    if isinstance(obj, dict):
        out = {}
        for k, v in list(obj.items()):
            key_text = (
                _decode_loc_bytes(k)
                if isinstance(k, bytes)
                else (k if isinstance(k, _loc_text_types) else str(k))
            )
            out[key_text] = _sanitize_loc_tree(v, depth + 1)
        return out
    return repr(obj)


def write_location_json(path, pid, result):
    """在内存消毒并序列化为严格标准 JSON（禁 NaN），再经唯一临时文件原子落盘。"""
    try:
        raw = json.dumps(_sanitize_loc_tree(result), ensure_ascii=True, allow_nan=False).encode(
            'utf-8'
        )
    except Exception as error:
        req = result.get('request')
        req_clean = _sanitize_loc_tree(req) if req is not None else None
        raw = json.dumps(
            {
                'pid': pid,
                'request': req_clean,
                'status': 'error',
                'error': 'result-encode: ' + repr(error),
            },
            ensure_ascii=True,
            allow_nan=False,
        ).encode('utf-8')
    tid = _loc_thread.get_ident()
    tmp_path = '%s.%d.%d.tmp' % (path, pid, tid)
    try:
        with open(tmp_path, 'wb') as f:
            f.write(raw)
            f.flush()
        if hasattr(os, 'replace'):
            os.replace(tmp_path, path)
        else:
            if os.path.exists(path):
                os.remove(path)
            os.rename(tmp_path, path)
    except Exception:
        try:
            if os.path.exists(tmp_path):
                os.remove(tmp_path)
        except Exception:
            pass
        raise
