# 只检查已加载的活动模块与公共 cdata 配置，不读取账号、调用游戏函数或导入游戏模块。
# __reader_root__ 由读取器显式注入；结果与异常写入独立、带时间戳的本地文件。


def _zaiji_read_activity_overview():
    """无参数；有界枚举活动公共配置与静态代码引用，写入独立输出目录。"""
    import json
    import os
    import sys
    import time
    import traceback
    import types

    # result 标识实际进程和探针版本；未取得模块时不声称已提取到活动。
    result = {'pid': os.getpid(), 'probe_version': 3, 'ok': False, 'modules': []}
    try:
        # terms 仅匹配活动及福利相关的模块名称，避免遍历玩家数据。
        terms = ('activity', 'huodong', 'actcenter', 'eventcenter', 'welfare')
        result['modules'] = sorted(
            name for name in sys.modules if any(term in name.lower() for term in terms)
        )
        # shapes、hints 分别输出公共配置结构和活动界面的静态代码引用。
        shapes = {}
        hints = {}
        # public_tables 只导出活动总览、时间基础表和活动通知白名单。
        public_tables = ('Activity_UI', 'activity', 'activity_notice', 'activity_upcoming')
        # targets 来自第一轮已核实的加载模块，只缩小静态代码检查范围。
        targets = ('ui.ActivityPanel', 'com.ActivityData', 'com.EnterActivity')
        for name in result['modules'][:500]:
            # namespace 是现有模块字典，不触发动态属性或新模块加载。
            namespace = vars(sys.modules[name])
            if name.startswith('com.data.cdata.'):
                # data 仅限游戏公共配置，样本保留字段结构与基础类型。
                data = namespace.get('data')
                if name.rsplit('.', 1)[-1] in public_tables:
                    shapes[name] = _zaiji_activity_public_rows(data)
                    continue
                if not isinstance(data, dict):
                    shapes[name] = {
                        'type': type(data).__name__,
                        'members': {
                            field: type(item).__name__
                            for field, item in list(namespace.items())[:40]
                        },
                    }
                    continue
                shapes[name] = {'count': len(data), 'samples': {}}
                for key, value in list(data.items())[:3]:
                    if not isinstance(value, dict):
                        continue
                    shapes[name]['samples'][str(key)] = {
                        str(field): repr(item)[:300] for field, item in list(value.items())[:60]
                    }
                continue
            if name not in targets:
                continue
            for member, value in list(namespace.items()):
                # 类字典只检查已存在的方法，不实例化类或执行属性。
                if (
                    type(value).__name__ in ('type', 'classobj')
                    and getattr(value, '__module__', None) != name
                ):
                    continue
                members = (
                    vars(value).items()
                    if type(value).__name__ in ('type', 'classobj')
                    else [(member, value)]
                )
                for method_name, method in list(members):
                    # function、code 兼容宿主 Python 2 的方法，常量限于静态文本和数值。
                    function = getattr(method, '__func__', getattr(method, 'im_func', method))
                    code = getattr(function, '__code__', getattr(function, 'func_code', None))
                    if not isinstance(code, types.CodeType):
                        continue
                    hints[name + '.' + member + '.' + method_name] = {
                        'names': list(code.co_names),
                        'constants': [
                            repr(item)[:500]
                            for item in code.co_consts[:60]
                            if item is None or isinstance(item, (str, int, float))
                        ],
                    }
        result['config_shapes'] = shapes
        result['code_hints'] = hints
        # dynamic 是已加载模块引用中的活动公共下发表，只读取 DATA_ACTIVITY。
        dynamic = vars(sys.modules.get('com.ActivityData')).get('DynamicConfigData')
        if dynamic is not None:
            dynamic_data = vars(dynamic).get('DATA_ACTIVITY')
            result['dynamic_activity'] = _zaiji_activity_public_rows(dynamic_data)
        result['dynamic_modules'] = [name for name in sys.modules if 'DynamicConfigData' in name]
        result['ok'] = True
    except Exception:
        result['error'] = traceback.format_exc()
    # path、temporary 保留历史检测证据，序列化后原子落盘，不覆盖正式账号结果。
    path = os.path.join(
        __reader_root__, 'activity-overview-%d-%d.json' % (os.getpid(), int(time.time() * 1000))
    )
    temporary = path + '.tmp'
    with open(temporary, 'w') as output:
        json.dump(result, output, ensure_ascii=True)
    os.rename(temporary, path)


try:
    _zaiji_read_activity_overview()
finally:
    del _zaiji_read_activity_overview
    globals().pop('_zaiji_activity_public_value', None)
    globals().pop('_zaiji_activity_public_rows', None)
