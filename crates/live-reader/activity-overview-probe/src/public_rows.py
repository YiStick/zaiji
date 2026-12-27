# 公共配置的有界基础值快照，兼容 Py2 unicode/long、拦截非有限浮点并避免未知对象 str() 崩溃。
try:
    _pub_str_types = (basestring,)
    _pub_int_types = (int, long)
except NameError:
    _pub_str_types = (str,)
    _pub_int_types = (int,)


def _safe_pub_text(val):
    """安全将键名或字节串转为文本，避免 Py2 对非 ASCII unicode 调用 str() 抛出异常。"""
    if isinstance(val, bytes):
        for enc in ('utf-8', 'gbk'):
            try:
                return val.decode(enc)
            except Exception:
                pass
        return val.decode('utf-8', 'replace')
    if isinstance(val, _pub_str_types):
        return val
    return str(val)


def _zaiji_activity_public_value(value, depth=0):
    """value 为公共配置值，depth 限制嵌套层数；返回 JSON 基础值或明确截断标记。"""
    if value is None or isinstance(value, bool):
        return value
    if isinstance(value, _pub_int_types):
        return value
    if isinstance(value, float):
        return (
            value if (value == value and value != float('inf') and value != float('-inf')) else None
        )
    if isinstance(value, bytes):
        return _safe_pub_text(value)[:1200]
    if isinstance(value, _pub_str_types):
        return value[:1200]
    if depth > 5:
        return {'__truncated__': True}
    if isinstance(value, (list, tuple)):
        return [_zaiji_activity_public_value(item, depth + 1) for item in list(value)[:80]]
    if type(value).__name__ in ('dict', 'taggeddict', 'bindict', 'BindictProxy'):
        return {
            _safe_pub_text(key): _zaiji_activity_public_value(item, depth + 1)
            for key, item in list(value.items())[:100]
        }
    return {'__type__': type(value).__name__}


def _zaiji_activity_public_rows(data):
    """data 是白名单公共配置映射；返回最多五千条记录，保留实际总数和截断信息。"""
    if type(data).__name__ not in ('dict', 'taggeddict', 'bindict', 'BindictProxy'):
        return {'type': type(data).__name__, 'rows': None}
    pairs = list(data.items())
    return {
        'count': len(pairs),
        'truncated': len(pairs) > 5000,
        'rows': {
            _safe_pub_text(key): _zaiji_activity_public_value(value) for key, value in pairs[:5000]
        },
    }


def _zaiji_activity_sanitize_json(obj, depth=0):
    """递归消毒探针输出结构，确保 CP936 异常栈与混合编码字节串均可安全序列化。"""
    if depth > 16 or obj is None or isinstance(obj, bool):
        return obj if depth <= 16 else None
    if isinstance(obj, _pub_int_types):
        return obj
    if isinstance(obj, float):
        return obj if (obj == obj and obj != float('inf') and obj != float('-inf')) else None
    if isinstance(obj, bytes):
        return _safe_pub_text(obj)
    if isinstance(obj, _pub_str_types):
        return obj
    if isinstance(obj, (list, tuple)):
        return [_zaiji_activity_sanitize_json(v, depth + 1) for v in list(obj)]
    if isinstance(obj, dict):
        return dict(
            (_safe_pub_text(k), _zaiji_activity_sanitize_json(v, depth + 1))
            for k, v in list(obj.items())
        )
    return _safe_pub_text(repr(obj))
