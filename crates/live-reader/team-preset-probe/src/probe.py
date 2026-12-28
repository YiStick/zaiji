# -*- coding: utf-8 -*-
# 读取已核实的队伍预设字段及其模型结构，顶层递归消毒 UTF-8/GBK 字节串与非有限浮点并保护原子落盘。


def _zaiji_read_team_presets():
    """无参数；只读预设对象并向指定目录写入有深度和数量限制的诊断结果。"""
    import json
    import os
    import sys
    import traceback

    try:
        import thread as _tp_thread
    except ImportError:
        import _thread as _tp_thread

    try:
        string_types = (basestring,)
        int_types = (int, long)
        number_types = (int, long, float)
    except NameError:
        string_types = (str,)
        int_types = (int,)
        number_types = (int, float)
    budget = [10000]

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

    def _sanitize_tree(obj, depth=0):
        if depth > 20 or obj is None or isinstance(obj, bool) or isinstance(obj, int_types):
            return obj if depth <= 20 else None
        if isinstance(obj, float):
            return obj if (obj == obj and obj != float('inf') and obj != float('-inf')) else None
        if isinstance(obj, string_types + (bytes,)):
            return _safe_text(obj)
        if isinstance(obj, (list, tuple)):
            return [_sanitize_tree(v, depth + 1) for v in list(obj)]
        if isinstance(obj, dict):
            return dict((_safe_text(k), _sanitize_tree(v, depth + 1)) for k, v in list(obj.items()))
        return _safe_text(repr(obj))

    def snapshot(value, depth=0):
        budget[0] -= 1
        if budget[0] < 0 or depth > 10:
            return {'__truncated__': True}
        if value is None or isinstance(value, bool) or isinstance(value, int_types):
            return value
        if isinstance(value, float):
            return (
                value
                if (value == value and value != float('inf') and value != float('-inf'))
                else None
            )
        if isinstance(value, string_types + (bytes,)):
            return _safe_text(value)[:500]
        if isinstance(value, (list, tuple)):
            seq = list(value)
            rows = [snapshot(item, depth + 1) for item in seq[:100]]
            if len(seq) > 100:
                rows.append({'__remaining__': len(seq) - 100})
            return rows
        if isinstance(value, dict):
            pairs = list(value.items())
            rows = {}
            for key, item in pairs[:100]:
                if isinstance(key, string_types + (bytes,) + number_types) and not isinstance(
                    key, bool
                ):
                    rows[_safe_text(key)] = snapshot(item, depth + 1)
            if len(pairs) > 100:
                rows['__remaining__'] = len(pairs) - 100
            return rows
        model_type = type(value)
        if getattr(model_type, '__module__', '') == 'com.TeamPrefabData':
            return {
                '__type__': _safe_text(model_type.__name__),
                'fields': snapshot(getattr(value, '__dict__', {}), depth + 1),
            }
        return {'__type__': _safe_text(model_type.__name__)}

    pid = os.getpid()
    result = {'pid': pid, 'ok': False, 'errors': {}}
    try:
        g_mod = sys.modules.get('Globals')
        player = getattr(g_mod, 'player1', None) if g_mod is not None else None
        if type(player).__name__ != 'ClientAvatar':
            raise ValueError('Globals.player1 is not a ClientAvatar')
        for field_name in ('heroTeamPrefabGroup', 'heroTeamPrefabs'):
            try:
                result[field_name] = snapshot(getattr(player, field_name))
            except Exception as error:
                result[field_name] = None
                result['errors'][field_name] = _safe_text(repr(error))
        candidates = {}
        for field_name in dir(player):
            field_u = _safe_text(field_name)
            if not any(word in field_u.lower() for word in ('prefab', 'solution', 'lineup')):
                continue
            try:
                raw = getattr(player, field_name)
                if not callable(raw):
                    candidates[field_u] = snapshot(raw)
            except Exception as error:
                candidates[field_u] = {'error': _safe_text(repr(error))}
        result['candidate_fields'] = candidates
        getters = {}
        for method_name in (
            'getHeroNewPrefabTeamInfo',
            'getHeroPrefabTeamGroupInfo',
            'getHeroPrefabTeamInfo',
        ):
            method = getattr(player, method_name, None)
            fn_obj = getattr(method, '__func__', getattr(method, 'im_func', method))
            code = getattr(fn_obj, '__code__', getattr(fn_obj, 'func_code', None))
            getters[method_name] = {
                'names': [_safe_text(n) for n in list(getattr(code, 'co_names', ()))],
                'constants': snapshot(getattr(code, 'co_consts', ())),
            }
        result['getters'] = getters
        result['loaded_prefab_modules'] = [
            _safe_text(name)
            for name, m_obj in list(sys.modules.items())
            if m_obj is not None
            and isinstance(name, string_types + (bytes,))
            and 'prefab' in _safe_text(name).lower()
        ]
        records = getattr(player, 'recordparam', {})
        if isinstance(records, dict):
            result['prefab_records'] = {
                _safe_text(key): snapshot(value)
                for key, value in list(records.items())
                if isinstance(key, string_types + (bytes,)) and 'prefab' in _safe_text(key).lower()
            }
        model_module = sys.modules.get('com.TeamPrefabData')
        result['models'] = {}
        if model_module is not None and hasattr(model_module, '__dict__'):
            for name, model in list(model_module.__dict__.items()):
                if (
                    type(model).__name__ not in ('type', 'classobj')
                    or getattr(model, '__module__', '') != 'com.TeamPrefabData'
                ):
                    continue
                methods = {}
                for method_name, method in list(getattr(model, '__dict__', {}).items()):
                    fn_obj = getattr(method, '__func__', getattr(method, 'im_func', method))
                    code = getattr(fn_obj, '__code__', getattr(fn_obj, 'func_code', None))
                    if code is None:
                        continue
                    methods[_safe_text(method_name)] = {
                        'names': [_safe_text(n) for n in list(code.co_names)],
                        'constants': snapshot(list(code.co_consts)[:60]),
                    }
                result['models'][_safe_text(name)] = methods
        result['ok'] = not result['errors']
    except Exception:
        result['error'] = _safe_text(traceback.format_exc())

    path = os.path.join(__reader_root__, 'team-presets-%d.json' % pid)
    temporary = '%s.%d.%d.tmp' % (path, pid, _tp_thread.get_ident())
    try:
        raw_bytes = json.dumps(_sanitize_tree(result), ensure_ascii=True, allow_nan=False).encode(
            'utf-8'
        )
    except Exception as enc_err:
        err_doc = {'pid': pid, 'ok': False, 'error': 'encode: ' + _safe_text(repr(enc_err))}
        raw_bytes = json.dumps(err_doc, ensure_ascii=True, allow_nan=False).encode('utf-8')
    try:
        with open(temporary, 'wb') as output:
            output.write(raw_bytes)
            output.flush()
        if hasattr(os, 'replace'):
            os.replace(temporary, path)
        else:
            if os.path.exists(path):
                os.remove(path)
            os.rename(temporary, path)
    except Exception:
        if os.path.exists(temporary):
            try:
                os.remove(temporary)
            except Exception:
                pass
        raise


try:
    _zaiji_read_team_presets()
finally:
    del _zaiji_read_team_presets
