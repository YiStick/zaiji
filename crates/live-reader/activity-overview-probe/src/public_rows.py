# 公共配置的有界基础值快照，允许已核实的 BindictProxy，不展开玩家对象和未知实例。


def _zaiji_activity_public_value(value, depth=0):
    """value 为公共配置值，depth 限制嵌套层数；返回 JSON 基础值或明确截断标记。"""
    if value is None or isinstance(value, (bool, int, float, str)):
        return value[:1200] if isinstance(value, str) else value
    if depth > 5:
        return {'__truncated__': True}
    if isinstance(value, (list, tuple)):
        return [_zaiji_activity_public_value(item, depth + 1) for item in value[:80]]
    if type(value).__name__ in ('dict', 'taggeddict', 'bindict', 'BindictProxy'):
        return {
            str(key): _zaiji_activity_public_value(item, depth + 1)
            for key, item in list(value.items())[:100]
        }
    return {'__type__': type(value).__name__}


def _zaiji_activity_public_rows(data):
    """data 是白名单公共配置映射；返回最多五千条记录，保留实际总数和截断信息。"""
    if type(data).__name__ not in ('dict', 'taggeddict', 'bindict', 'BindictProxy'):
        return {'type': type(data).__name__, 'rows': None}
    # pairs 是对公开配置的浅快照，不执行游戏资格判断、网络或领取方法。
    pairs = list(data.items())
    return {
        'count': len(pairs),
        'truncated': len(pairs) > 5000,
        'rows': {str(key): _zaiji_activity_public_value(value) for key, value in pairs[:5000]},
    }
