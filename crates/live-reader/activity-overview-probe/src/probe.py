# 只检查已加载的活动模块与公共 cdata 配置，防御 sys.modules 缓存 None 项导致 vars(None) 崩溃。


def _zaiji_read_activity_overview():
    """无参数；有界枚举活动公共配置与静态代码引用，写入独立输出目录。"""
    import json
    import os
    import sys
    import time
    import traceback
    import types

    try:
        str_types = (basestring,)
        int_types = (int, long)
    except NameError:
        str_types = (str,)
        int_types = (int,)

    result = {'pid': os.getpid(), 'probe_version': 3, 'ok': False, 'modules': []}
    try:
        terms = ('activity', 'huodong', 'actcenter', 'eventcenter', 'welfare')
        mod_names = [
            _safe_pub_text(n)
            for n in list(sys.modules.keys())
            if isinstance(n, str_types + (bytes,))
        ]
        result['modules'] = sorted(
            name for name in mod_names if any(term in name.lower() for term in terms)
        )
        shapes = {}
        hints = {}
        public_tables = ('Activity_UI', 'activity', 'activity_notice', 'activity_upcoming')
        targets = ('ui.ActivityPanel', 'com.ActivityData', 'com.EnterActivity')
        for name in result['modules'][:500]:
            mod_obj = sys.modules.get(name)
            if mod_obj is None or not hasattr(mod_obj, '__dict__'):
                continue
            namespace = vars(mod_obj)
            if name.startswith('com.data.cdata.'):
                data = namespace.get('data')
                if name.rsplit('.', 1)[-1] in public_tables:
                    shapes[name] = _zaiji_activity_public_rows(data)
                    continue
                if not isinstance(data, dict):
                    shapes[name] = {
                        'type': type(data).__name__,
                        'members': {
                            _safe_pub_text(field): type(item).__name__
                            for field, item in list(namespace.items())[:40]
                        },
                    }
                    continue
                shapes[name] = {'count': len(data), 'samples': {}}
                for key, value in list(data.items())[:3]:
                    if not isinstance(value, dict):
                        continue
                    shapes[name]['samples'][_safe_pub_text(key)] = {
                        _safe_pub_text(field): _safe_pub_text(repr(item))[:300]
                        for field, item in list(value.items())[:60]
                    }
                continue
            if name not in targets:
                continue
            for member, value in list(namespace.items()):
                member_u = _safe_pub_text(member)
                if (
                    type(value).__name__ in ('type', 'classobj')
                    and getattr(value, '__module__', None) != name
                ):
                    continue
                members = (
                    list(vars(value).items())
                    if (type(value).__name__ in ('type', 'classobj') and hasattr(value, '__dict__'))
                    else [(member_u, value)]
                )
                for method_name, method in members:
                    function = getattr(method, '__func__', getattr(method, 'im_func', method))
                    code = getattr(function, '__code__', getattr(function, 'func_code', None))
                    if not isinstance(code, types.CodeType):
                        continue
                    hints[name + '.' + member_u + '.' + _safe_pub_text(method_name)] = {
                        'names': [_safe_pub_text(n) for n in list(code.co_names)],
                        'constants': [
                            _safe_pub_text(repr(item))[:500]
                            for item in code.co_consts[:60]
                            if item is None
                            or isinstance(item, str_types + (bytes,) + int_types + (float,))
                        ],
                    }
        result['config_shapes'] = shapes
        result['code_hints'] = hints
        act_mod = sys.modules.get('com.ActivityData')
        dynamic = (
            vars(act_mod).get('DynamicConfigData')
            if (act_mod is not None and hasattr(act_mod, '__dict__'))
            else None
        )
        if dynamic is not None and hasattr(dynamic, '__dict__'):
            dynamic_data = vars(dynamic).get('DATA_ACTIVITY')
            result['dynamic_activity'] = _zaiji_activity_public_rows(dynamic_data)
        result['dynamic_modules'] = [name for name in mod_names if 'DynamicConfigData' in name]
        result['ok'] = True
    except Exception:
        result['error'] = _safe_pub_text(traceback.format_exc())

    path = os.path.join(
        __reader_root__, 'activity-overview-%d-%d.json' % (os.getpid(), int(time.time() * 1000))
    )
    temporary = path + '.tmp'
    clean_res = _zaiji_activity_sanitize_json(result)
    raw = json.dumps(clean_res, ensure_ascii=True, allow_nan=False).encode('utf-8')
    try:
        with open(temporary, 'wb') as output:
            output.write(raw)
            output.flush()
        if hasattr(os, 'replace'):
            os.replace(temporary, path)
        else:
            if os.path.exists(path):
                os.remove(path)
            os.rename(temporary, path)
    except Exception:
        try:
            if os.path.exists(temporary):
                os.remove(temporary)
        except Exception:
            pass
        raise


try:
    _zaiji_read_activity_overview()
finally:
    del _zaiji_read_activity_overview
    globals().pop('_zaiji_activity_public_value', None)
    globals().pop('_zaiji_activity_public_rows', None)
    globals().pop('_zaiji_activity_sanitize_json', None)
