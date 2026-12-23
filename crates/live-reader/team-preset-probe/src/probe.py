# -*- coding: utf-8 -*-
# 读取已核实的队伍预设字段及其模型结构，不调用方法，不修改游戏对象。
# __reader_root__ 由现有 Rust 入口传入；输出只包含预设，不导出完整玩家对象。


def _zaiji_read_team_presets():
    """无参数；只读预设对象并向指定目录写入有深度和数量限制的诊断结果。"""
    import json
    import os
    import sys
    import traceback

    # string_types、number_types 兼容实际宿主的 Python 基础标量。
    try:
        string_types = (basestring,)
        number_types = (int, long, float)
    except NameError:
        string_types = (str,)
        number_types = (int, float)
    # budget 限制总节点数，避免意外递归至大型对象图。
    budget = [10000]

    def snapshot(value, depth=0):
        """value 为预设字段，depth 为递归层级；返回有界基础值，未知对象仅记录类型。"""
        budget[0] -= 1
        if budget[0] < 0 or depth > 10:
            return {'__truncated__': True}
        if value is None or isinstance(value, (bool,) + number_types):
            return value
        if isinstance(value, string_types):
            return value[:500]
        if isinstance(value, (list, tuple)):
            # rows 保留预设成员和装备的原始顺序，不重排或去重。
            rows = [snapshot(item, depth + 1) for item in value[:100]]
            if len(value) > 100:
                rows.append({'__remaining__': len(value) - 100})
            return rows
        if isinstance(value, dict):
            # pairs 为读取时的浅快照；键不调用任意对象的自定义字符串方法。
            pairs = list(value.items())
            rows = {}
            for key, item in pairs[:100]:
                if isinstance(key, string_types + number_types):
                    rows[str(key)] = snapshot(item, depth + 1)
            if len(pairs) > 100:
                rows['__remaining__'] = len(pairs) - 100
            return rows
        # model_type 仅允许继续展开队伍预设模型，其他对象不会导出内容。
        model_type = type(value)
        if model_type.__module__ == 'com.TeamPrefabData':
            return {
                '__type__': model_type.__name__,
                'fields': snapshot(getattr(value, '__dict__', {}), depth + 1),
            }
        return {'__type__': model_type.__name__}

    # result 绑定实际进程；errors 保留单个字段异常，缺失不当作空预设。
    result = {'pid': os.getpid(), 'ok': False, 'errors': {}}
    try:
        # player 仅定位当前角色，正式读取器也使用相同入口和类型核对。
        player = getattr(sys.modules.get('Globals'), 'player1', None)
        if type(player).__name__ != 'ClientAvatar':
            raise ValueError('Globals.player1 is not a ClientAvatar')
        for field_name in ('heroTeamPrefabGroup', 'heroTeamPrefabs'):
            try:
                # raw 只来自历史诊断已确认的两个队伍预设字段。
                raw = getattr(player, field_name)
                result[field_name] = snapshot(raw)
            except Exception as error:
                result[field_name] = None
                result['errors'][field_name] = str(error)
        # candidates 只记录与队伍预设有关的非方法字段，定位新版容器而非导出玩家对象。
        candidates = {}
        for field_name in dir(player):
            if not any(word in field_name.lower() for word in ('prefab', 'solution', 'lineup')):
                continue
            try:
                raw = getattr(player, field_name)
                if not callable(raw):
                    candidates[field_name] = snapshot(raw)
            except Exception as error:
                candidates[field_name] = {'error': str(error)}
        result['candidate_fields'] = candidates
        # getters 只解析函数代码引用，绝不调用名称中带 get 的游戏方法。
        getters = {}
        for method_name in (
            'getHeroNewPrefabTeamInfo',
            'getHeroPrefabTeamGroupInfo',
            'getHeroPrefabTeamInfo',
        ):
            method = getattr(player, method_name, None)
            code = getattr(method, '__code__', None)
            getters[method_name] = {
                'names': list(getattr(code, 'co_names', ())),
                'constants': snapshot(getattr(code, 'co_consts', ())),
            }
        result['getters'] = getters
        result['loaded_prefab_modules'] = [
            name for name in list(sys.modules.keys()) if 'prefab' in name.lower()
        ]
        # recordparam 只读取键名含 prefab 的局部记录，不输出其他玩家记录。
        records = getattr(player, 'recordparam', {})
        if isinstance(records, dict):
            result['prefab_records'] = {
                key: snapshot(value)
                for key, value in list(records.items())
                if isinstance(key, string_types) and 'prefab' in key.lower()
            }
        # model_module 仅查看已加载模型的函数引用，不导入新模块或执行游戏方法。
        model_module = sys.modules.get('com.TeamPrefabData')
        result['models'] = {}
        for name, model in list(getattr(model_module, '__dict__', {}).items()):
            if not isinstance(model, type) or model.__module__ != 'com.TeamPrefabData':
                continue
            # methods 记录模型方法引用的真实字段，辅助解释队伍与装备的对应关系。
            methods = {}
            for method_name, method in list(model.__dict__.items()):
                code = getattr(method, '__code__', None)
                if code is None:
                    continue
                methods[method_name] = {
                    'names': list(code.co_names),
                    'constants': [
                        item[:200] if isinstance(item, string_types) else item
                        for item in code.co_consts
                        if item is None or isinstance(item, string_types + number_types)
                    ][:60],
                }
            result['models'][name] = methods
        result['ok'] = not result['errors']
    except Exception:
        result['error'] = traceback.format_exc()

    # path、temporary 为独立研究输出和中间文件，不覆盖正式读取结果。
    path = os.path.join(__reader_root__, 'team-presets-%d.json' % os.getpid())
    temporary = path + '.tmp'
    with open(temporary, 'w') as output:
        json.dump(result, output, ensure_ascii=True)
    if hasattr(os, 'replace'):
        os.replace(temporary, path)
    else:
        if os.path.exists(path):
            os.remove(path)
        os.rename(temporary, path)


try:
    _zaiji_read_team_presets()
finally:
    del _zaiji_read_team_presets
