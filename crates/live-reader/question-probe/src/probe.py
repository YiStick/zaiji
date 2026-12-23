# 只列出已加载的静态题表模块及字段，不访问角色、聊天或登录数据。
def _zaiji_probe_static_questions():
    # 所有临时变量均限制在函数内，避免覆盖游戏主模块变量。
    import sys
    import json
    import os
    import traceback

    try:
        # names 是模块名快照，rows 保存与答题有关的静态模块描述。
        names = list(sys.modules.keys())
        rows = []
        for name in names:
            if not isinstance(name, str):
                continue
            if not any(
                word in name.lower()
                for word in ('question', 'quiz', 'answer', 'exam', 'wenda', 'dati')
            ):
                continue
            # module 和 fields 仅包含模块级字段，不枚举账号运行对象。
            module = sys.modules.get(name)
            fields = []
            for key, value in list(getattr(module, '__dict__', {}).items()):
                if key.startswith('__'):
                    continue
                item = {'name': key, 'type': type(value).__name__}
                if isinstance(value, (dict, list, tuple)):
                    item['count'] = len(value)
                    if isinstance(value, dict):
                        item['keys'] = [str(k) for k in list(value.keys())[:8]]
                fields.append(item)
            rows.append({'module': name, 'fields': fields})
        result = {
            'modules': rows,
            'static_module_count': len([n for n in names if n.startswith('com.data.')]),
        }
        # dusk 是逢魔答题界面模块，仅分析函数引用和静态数据模块的结构。
        dusk = sys.modules.get('module.dusk.DuskAnswerPanel')
        panel = getattr(dusk, 'DuskAnswerPanel', None)
        methods = []
        for key, value in list(getattr(panel, '__dict__', {}).items()):
            code = getattr(value, '__code__', None)
            if code is not None:
                methods.append({'name': key, 'references': list(code.co_names)})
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
            table = getattr(dusk, key, None)
            members = []
            for field, value in list(getattr(table, '__dict__', {}).items()):
                if field.startswith('__'):
                    continue
                item = {'name': field, 'type': type(value).__name__}
                if isinstance(value, (list, tuple, dict)):
                    item['count'] = len(value)
                    if isinstance(value, dict):
                        item['keys'] = [str(k) for k in list(value.keys())[:5]]
                members.append(item)
            tables.append(
                {'name': key, 'module': getattr(table, '__name__', None), 'fields': members}
            )
        result['dusk_tables'] = tables
        # constants 仅用于核实界面如何取出题目及答案字段，不调用界面函数。
        refresh = getattr(panel, 'refreshPanel', None)
        result['dusk_constants'] = [
            str(v)[:400]
            for v in getattr(getattr(refresh, '__code__', None), 'co_consts', ())
            if isinstance(v, (str, int, tuple))
        ]
        samples = []
        for key in ('DATA_EVENTS', 'DATA_EVENT2'):
            table = getattr(dusk, key, None)
            data = getattr(table, 'data', None)
            try:
                pairs = list(data.items())
                samples.append(
                    {
                        'name': key,
                        'count': len(pairs),
                        'sample': [repr(v)[:2500] for v in pairs[:3]],
                    }
                )
            except Exception as error:
                samples.append(
                    {
                        'name': key,
                        'error': str(error),
                        'methods': [v for v in dir(data) if not v.startswith('__')],
                    }
                )
        result['dusk_samples'] = samples
        # game_rows 仅保留题目、选项和题表明确给出的正确选项编号。
        game_rows = []
        for question_id, raw in getattr(getattr(dusk, 'DATA_EVENT2', None), 'data', {}).items():
            game_rows.append(
                dict(
                    (key, raw.get(key))
                    for key in (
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
        result['game_questions'] = sorted(game_rows, key=lambda row: row['id'])
    except Exception:
        result = {'error': traceback.format_exc()}

    # 结果仅写入本次进程专用的探测文件，不包含角色账号数据；以二进制 UTF-8 写盘兼容游戏 Py2.7 与测试 Py3。
    payload = json.dumps(result, ensure_ascii=False)
    data = payload.encode('utf-8') if not isinstance(payload, bytes) else payload
    with open(
        os.path.join(os.path.dirname(__probe_root__), 'questions-probe-%s.json' % os.getpid()),
        'wb',
    ) as output:
        output.write(data)


try:
    _zaiji_probe_static_questions()
finally:
    del _zaiji_probe_static_questions
