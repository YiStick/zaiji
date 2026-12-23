# 有界输出结界相关字段；仅展开已核实的结界模型，屏蔽身份与凭据。
# 本文件由 lib.rs 先于 inspect_code.py 和 probe.py 嵌入，不独立访问游戏。


def _zaiji_realm_snapshotter():
    """无参数；返回单次读取的序列化函数，限制深度、集合长度与总节点数。"""
    # string_types、number_types 兼容实际游戏解释器；remaining 是共享节点预算。
    try:
        string_types = (basestring,)
        number_types = (int, long, float)
    except NameError:
        string_types = (str,)
        number_types = (int, float)
    remaining = [12000]

    def snapshot(value, depth=0):
        """value 是候选字段，depth 是当前层级；返回基础值或明确的截断标记。"""
        remaining[0] -= 1
        if remaining[0] < 0 or depth > 7:
            return {'__truncated__': True}
        if value is None or isinstance(value, (bool,) + number_types):
            return value
        if isinstance(value, string_types):
            if len(value) == 24 and all(letter in '0123456789abcdef' for letter in value):
                return '<redacted-id>'
            return value[:500]
        if isinstance(value, (list, tuple)):
            # rows 保留原始顺序，尾部记录未展开数量。
            rows = [snapshot(item, depth + 1) for item in value[:40]]
            if len(value) > 40:
                rows.append({'__remaining__': len(value) - 40})
            return rows
        if isinstance(value, dict):
            # rows、pairs 为输出和读取时的浅快照；不调用未知键的字符串转换。
            rows = {}
            pairs = list(value.items())
            for key_index, (key, item) in enumerate(pairs[:60]):
                if not isinstance(key, string_types + number_types):
                    continue
                # normalized 仅用于屏蔽身份或凭据，不改变实际奖励字段名称。
                normalized = str(key).lower().replace('_', '')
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
                # output_key 将实例标识替换为顺序标签，保留多个分组而不泄露编号。
                output_key = str(key)
                if len(output_key) == 24 and all(
                    letter in '0123456789abcdef' for letter in output_key
                ):
                    output_key = '<redacted-id-%d>' % key_index
                rows[output_key] = snapshot(item, depth + 1)
            if len(pairs) > 60:
                rows['__remaining__'] = len(pairs) - 60
            return rows
        # model_type 只允许结界数据模型展开自身字段，其他对象只记录类型。
        model_type = type(value)
        if 'jiejie' in model_type.__module__.lower():
            return {
                '__type__': model_type.__name__,
                'fields': snapshot(getattr(value, '__dict__', {}), depth + 1),
            }
        return {'__type__': model_type.__name__}

    return snapshot
