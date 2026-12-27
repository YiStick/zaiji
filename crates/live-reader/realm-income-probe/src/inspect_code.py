# 检查已加载的结界函数引用，不执行这些函数或导入游戏模块（兼容 Py2 UTF-8/GBK 常量与非有限浮点拦截）。


def _zaiji_realm_code_summary(value):
    """value 是已有函数或方法；返回代码引用与常量，没有 Python 代码时返回 None。"""
    import types

    try:
        string_types = (basestring,)
        int_types = (int, long)
    except NameError:
        string_types = (str,)
        int_types = (int,)

    def _dec(raw):
        if isinstance(raw, bytes):
            for enc in ('utf-8', 'gbk'):
                try:
                    return raw.decode(enc)
                except Exception:
                    pass
            return raw.decode('utf-8', 'replace')
        return raw

    function = getattr(value, '__func__', getattr(value, 'im_func', value))
    code = getattr(function, '__code__', getattr(function, 'func_code', None))
    if code is None:
        return None
    constants = []
    for item in code.co_consts[:100]:
        if isinstance(item, types.CodeType):
            continue
        if item is None or isinstance(item, (bool,) + int_types):
            constants.append(item)
        elif isinstance(item, float):
            if item == item and item != float('inf') and item != float('-inf'):
                constants.append(item)
        elif isinstance(item, bytes):
            constants.append(_dec(item)[:500])
        elif isinstance(item, string_types):
            constants.append(item[:500])
    return {'names': [_dec(n) for n in list(code.co_names)], 'constants': constants}
