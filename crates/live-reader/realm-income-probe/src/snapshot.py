# 有界输出结界相关字段；仅展开已核实的结界模型，屏蔽身份与凭据并拦截非有限浮点。


def _zaiji_realm_snapshotter():
    """无参数；返回单次读取的序列化函数，限制深度、集合长度与总节点数。"""
    try:
        string_types = (basestring,)
        int_types = (int, long)
        number_types = (int, long, float)
    except NameError:
        string_types = (str,)
        int_types = (int,)
        number_types = (int, float)
    remaining = [12000]

    def _safe_text(val):
        if isinstance(val, bytes):
            for enc in ('utf-8', 'gbk'):
                try:
                    return val.decode(enc)
                except Exception:
                    pass
            return val.decode('utf-8', 'replace')
        if isinstance(val, string_types):
            return val
        return str(val)

    def snapshot(value, depth=0):
        """value 是候选字段，depth 是当前层级；返回基础值或明确的截断标记。"""
        remaining[0] -= 1
        if remaining[0] < 0 or depth > 7:
            return {'__truncated__': True}
        if value is None or isinstance(value, bool):
            return value
        if isinstance(value, int_types):
            return value
        if isinstance(value, float):
            return (
                value
                if (value == value and value != float('inf') and value != float('-inf'))
                else None
            )
        if isinstance(value, string_types + (bytes,)):
            text = _safe_text(value)
            if len(text) == 24 and all(letter in '0123456789abcdef' for letter in text):
                return '<redacted-id>'
            return text[:500]
        if isinstance(value, (list, tuple)):
            seq = list(value)
            rows = [snapshot(item, depth + 1) for item in seq[:40]]
            if len(seq) > 40:
                rows.append({'__remaining__': len(seq) - 40})
            return rows
        if isinstance(value, dict):
            rows = {}
            pairs = list(value.items())
            for key_index, (key, item) in enumerate(pairs[:60]):
                if not isinstance(key, string_types + (bytes,) + number_types) or isinstance(
                    key, bool
                ):
                    continue
                output_key = _safe_text(key)
                normalized = output_key.lower().replace('_', '')
                if any(
                    word in normalized
                    for word in (
                        'password',
                        'token',
                        'cookie',
                        'session',
                        'ticket',
                        'login',
                        'credential',
                        'playername',
                        'playerid',
                        'friendname',
                        'friendid',
                        'guildname',
                        'guildid',
                        'account',
                        'uid',
                    )
                ):
                    continue
                if len(output_key) == 24 and all(
                    letter in '0123456789abcdef' for letter in output_key
                ):
                    output_key = '<redacted-id-%d>' % key_index
                rows[output_key] = snapshot(item, depth + 1)
            if len(pairs) > 60:
                rows['__remaining__'] = len(pairs) - 60
            return rows
        model_type = type(value)
        if 'jiejie' in getattr(model_type, '__module__', '').lower():
            return {
                '__type__': model_type.__name__,
                'fields': snapshot(getattr(value, '__dict__', {}), depth + 1),
            }
        return {'__type__': model_type.__name__}

    return snapshot
