# 检查已加载的结界函数引用，不执行这些函数或导入游戏模块。
# 宿主字节码编号与标准 dis 不一致，因此仅保留可靠的代码名称与常量。


def _zaiji_realm_code_summary(value):
    """value 是已有函数或方法；返回代码引用与常量，没有 Python 代码时返回 None。"""
    import types

    # function、code 兼容 Python 2 的绑定方法和普通函数。
    function = getattr(value, '__func__', getattr(value, 'im_func', value))
    code = getattr(function, '__code__', getattr(function, 'func_code', None))
    if code is None:
        return None
    # constants 只保留静态基础常量，跳过嵌套代码对象。
    constants = []
    for item in code.co_consts[:100]:
        if isinstance(item, types.CodeType):
            continue
        if item is None or isinstance(item, (str, bool, int, float)):
            constants.append(item[:500] if isinstance(item, str) else item)
    return {'names': list(code.co_names), 'constants': constants}
