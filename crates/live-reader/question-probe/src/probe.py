# 只列出已加载的静态题表模块及字段，不访问角色、聊天或登录数据（兼容 Py2.7 UTF-8/GBK 混合文本与原子落盘）。
def _zaiji_probe_static_questions():
    import json
    import os
    import sys
    import traceback

    try:
        text_types = (basestring,)
        int_types = (int, long)
    except NameError:
        text_types = (str,)
        int_types = (int,)

    def _to_unicode(val):
        if isinstance(val, bytes):
            for enc in ('utf-8', 'gbk'):
                try:
                    return val.decode(enc)
                except Exception:
                    pass
            return val.decode('utf-8', 'replace')
        return val

    def _safe_key(val):
        if isinstance(val, bytes):
            return _to_unicode(val)
        if isinstance(val, text_types):
            return val
        return str(val)

    def _sanitize_q(val, depth=0):
        if depth > 12 or val is None or isinstance(val, bool):
            return val if depth <= 12 else None
        if isinstance(val, int_types):
            return val
        if isinstance(val, float):
            return val if (val == val and val != float('inf') and val != float('-inf')) else None
        if isinstance(val, bytes):
            return _to_unicode(val)
        if isinstance(val, text_types):
            return val
        if isinstance(val, (list, tuple)):
            return [_sanitize_q(item, depth + 1) for item in list(val)]
        if isinstance(val, dict):
            return dict((_safe_key(k), _sanitize_q(v, depth + 1)) for k, v in list(val.items()))
        return _to_unicode(repr(val))

    try:
        names = [
            _to_unicode(n) for n in list(sys.modules.keys()) if isinstance(n, text_types + (bytes,))
        ]
        rows = []
        for name in names:
            if not any(
                word in name.lower()
                for word in ('question', 'quiz', 'answer', 'exam', 'wenda', 'dati')
            ):
                continue
            module = sys.modules.get(name)
            if module is None:
                continue
            fields = []
            for key, value in list(getattr(module, '__dict__', {}).items()):
                key_u = _safe_key(key)
                if key_u.startswith('__'):
                    continue
                item = {'name': key_u, 'type': type(value).__name__}
                if isinstance(value, (dict, list, tuple)):
                    item['count'] = len(value)
                    if isinstance(value, dict):
                        item['keys'] = [_safe_key(k) for k in list(value.keys())[:8]]
                fields.append(item)
            rows.append({'module': name, 'fields': fields})
        result = {
            'modules': rows,
            'static_module_count': len([n for n in names if n.startswith('com.data.')]),
        }
        dusk = sys.modules.get('module.dusk.DuskAnswerPanel')
        panel = getattr(dusk, 'DuskAnswerPanel', None) if dusk is not None else None
        methods = []
        for key, value in list(getattr(panel, '__dict__', {}).items()):
            code = getattr(value, '__code__', getattr(value, 'func_code', None))
            if code is not None:
                methods.append({'name': _safe_key(key), 'references': list(code.co_names)})
        result['dusk_methods'] = methods
        result['static_candidates'] = [
            n
            for n in names
            if n.startswith('com.data.')
            and any(
                word in n.lower()
                for word in ('dusk', 'question', 'answer', 'knowledge', 'quiz', 'puzzle')
            )
        ]
        tables = []
        for key in ('DATA_EVENTS', 'DATA_EVENT2'):
            table = getattr(dusk, key, None) if dusk is not None else None
            members = []
            for field, value in list(getattr(table, '__dict__', {}).items()):
                field_u = _safe_key(field)
                if field_u.startswith('__'):
                    continue
                item = {'name': field_u, 'type': type(value).__name__}
                if isinstance(value, (list, tuple, dict)):
                    item['count'] = len(value)
                    if isinstance(value, dict):
                        item['keys'] = [_safe_key(k) for k in list(value.keys())[:5]]
                members.append(item)
            tables.append(
                {'name': key, 'module': getattr(table, '__name__', None), 'fields': members}
            )
        result['dusk_tables'] = tables
        refresh = getattr(panel, 'refreshPanel', None) if panel is not None else None
        fn_obj = getattr(refresh, '__func__', getattr(refresh, 'im_func', refresh))
        code_obj = getattr(fn_obj, '__code__', getattr(fn_obj, 'func_code', None))
        result['dusk_constants'] = [
            _sanitize_q(v)[:400] if isinstance(v, text_types + (bytes,)) else _sanitize_q(v)
            for v in getattr(code_obj, 'co_consts', ())
            if isinstance(v, text_types + (bytes,) + int_types + (tuple,))
        ]
        samples = []
        for key in ('DATA_EVENTS', 'DATA_EVENT2'):
            table = getattr(dusk, key, None) if dusk is not None else None
            data = getattr(table, 'data', None)
            try:
                pairs = list(data.items())
                samples.append(
                    {
                        'name': key,
                        'count': len(pairs),
                        'sample': [_to_unicode(repr(v))[:2500] for v in pairs[:3]],
                    }
                )
            except Exception as error:
                samples.append(
                    {
                        'name': key,
                        'error': repr(error),
                        'methods': [v for v in dir(data) if not v.startswith('__')],
                    }
                )
        result['dusk_samples'] = samples
        ev2_data = getattr(getattr(dusk, 'DATA_EVENT2', None), 'data', None)
        game_rows = []
        if hasattr(ev2_data, 'items'):
            for _question_id, raw in list(ev2_data.items()):
                if not isinstance(raw, dict):
                    continue
                game_rows.append(
                    dict(
                        (k, _sanitize_q(raw.get(k)))
                        for k in (
                            'id',
                            'question',
                            'answer1',
                            'answer2',
                            'answer3',
                            'answer4',
                            'correct',
                        )
                    )
                )
        result['game_questions'] = sorted(game_rows, key=lambda row: row.get('id') or 0)
    except Exception:
        result = {'error': traceback.format_exc()}

    out_path = os.path.join(
        os.path.dirname(__probe_root__), 'questions-probe-%s.json' % os.getpid()
    )
    tmp_path = '%s.%d.tmp' % (out_path, os.getpid())
    try:
        clean = _sanitize_q(result)
        raw_bytes = json.dumps(clean, ensure_ascii=False, allow_nan=False).encode('utf-8')
    except Exception as enc_err:
        raw_bytes = json.dumps({'error': repr(enc_err)}, ensure_ascii=True, allow_nan=False).encode(
            'utf-8'
        )
    with open(tmp_path, 'wb') as output:
        output.write(raw_bytes)
        output.flush()
    if hasattr(os, 'replace'):
        os.replace(tmp_path, out_path)
    else:
        if os.path.exists(out_path):
            os.remove(out_path)
        os.rename(tmp_path, out_path)


try:
    _zaiji_probe_static_questions()
finally:
    del _zaiji_probe_static_questions
