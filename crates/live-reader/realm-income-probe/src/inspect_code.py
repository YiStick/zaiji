# 检查已加载的结界函数引用，不执行这些函数或导入游戏模块（兼容 Py2 unicode/long 与非有限浮点拦截）。


def _zaiji_realm_code_summary(value):
    """value 是已有函数或方法；返回代码引用与常量，没有 Python 代码时返回 None。"""
    import types

    try:
        string_types = (basestring,)
        int_types = (int, long)
    except NameError:
        string_types = (str,)
        int_types = (int,)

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
            constants.append(item.decode('utf-8', 'replace')[:500])
        elif isinstance(item, string_types):
            constants.append(item[:500])
    return {'names': list(code.co_names), 'constants': constants}
