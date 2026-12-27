# 游戏队伍预设、契灵实例及式神御魂绑定读取，直接读取 prefab_info 与 recordparam.ccs。
import sys

try:
    _preset_int_types = (int, long)
except NameError:
    _preset_int_types = (int,)


# 逐个字节串按 UTF-8 -> GBK -> UTF-8 replace 解码为文本。
def _preset_decode(val):
    if isinstance(val, bytes):
        for enc in ('utf-8', 'gbk'):
            try:
                return val.decode(enc)
            except Exception:
                pass
        return val.decode('utf-8', 'replace')
    return val


# 安全转换预设字典键，保留 Python 2.7 非 ASCII unicode 键名不触发 str() ASCII 编码崩溃。
def _preset_key_text(val):
    if isinstance(val, bytes):
        return _preset_decode(val)
    return val if isinstance(val, string_types) else str(val)


# 递归消毒 AI 技能扩展结构，过滤 NaN/Infinity 与未知 C++ 代理对象。
def _preset_clean_ai(val, depth=0):
    if depth > 8 or val is None or isinstance(val, bool):
        return val if depth <= 8 else None
    if isinstance(val, _preset_int_types):
        return val
    if isinstance(val, float):
        return val if (val == val and abs(val) != float('inf')) else None
    if isinstance(val, string_types + (bytes,)):
        return _preset_decode(val)
    if isinstance(val, (list, tuple)):
        return [_preset_clean_ai(item, depth + 1) for item in list(val)]
    if isinstance(val, dict):
        key_types = string_types + (bytes,) + _preset_int_types
        return dict(
            (_preset_key_text(k), _preset_clean_ai(v, depth + 1))
            for k, v in list(val.items())
            if isinstance(k, key_types) and not isinstance(k, bool)
        )
    return None


# value 为实例编号；返回安全文本，缺失保留 None，避免 Py2 unicode == bytes 比较告警或 str() 报错。
def preset_uid(value):
    if value is None:
        return None
    if isinstance(value, string_types + (bytes,)):
        return _preset_decode(value) or None
    if type(value).__name__ == 'ObjectId':
        return _preset_decode(str(value)) or None
    raise ValueError('invalid preset instance identifier')


# hero 为当前式神实例；返回游戏当前技能显示顺序，缺失保留 None。
def selected_skill_ids(hero):
    try:
        selected = getattr(hero, 'selectSkills')
        if not isinstance(selected, (list, tuple)):
            return None
        snap = list(selected)
        if any(isinstance(uid, bool) or not isinstance(uid, _preset_int_types) for uid in snap):
            return None
        return snap
    except Exception:
        return None


# 只读返回游戏完整御魂方案库所在配置，不触发保存或迁移。
def equipment_preset_config(player):
    parameter = sys.modules.get('com.param_def')
    config_key = getattr(getattr(parameter, 'ParamNameDef', None), 'CLIENT_CONFIG_SET', None)
    if config_key is None:
        raise ValueError('client config parameter is unavailable')
    config = player.recordparam.get(config_key)
    if not isinstance(config, dict):
        raise ValueError('client config set is unavailable')
    return config


# rows 为单条方案的队伍绑定；按原顺序产生式神与队伍实例编号。
def equipment_binding_keys(rows):
    if not isinstance(rows, list):
        raise ValueError('invalid equipment preset bindings')
    for row in list(rows):
        if not isinstance(row, (list, tuple)) or len(row) != 2:
            raise ValueError('invalid equipment preset binding')
        key = (preset_uid(row[0]), preset_uid(row[1]))
        if None in key:
            raise ValueError('equipment preset binding identifier is missing')
        yield key


# 按方案库顺序导出已保存的配装，包括有名称的空配装。
def saved_soul_plans(player):
    config = equipment_preset_config(player)
    drawers = config.get('equipDrawer')
    if not isinstance(drawers, list):
        raise ValueError('saved soul plans are unavailable')
    names, bindings = config.get('equipDrawerName'), config.get('equipDrawerYushe')
    result = []
    for index, drawer in enumerate(list(drawers)):
        if not isinstance(drawer, (list, tuple)) or len(drawer) > 6:
            raise ValueError('invalid saved soul plan')
        uids = [preset_uid(value) for value in list(drawer)]
        raw_name = names[index] if isinstance(names, (list, tuple)) and index < len(names) else None
        name = _preset_decode(raw_name) if isinstance(raw_name, string_types + (bytes,)) else None
        if not any(uids) and not (name and name.strip()):
            continue
        links = None
        if isinstance(bindings, list):
            try:
                rows = bindings[index] if index < len(bindings) else []
                links = [
                    {'heroUid': h_uid, 'teamId': t_id}
                    for h_uid, t_id in equipment_binding_keys(rows)
                ]
            except ValueError:
                links = None
        result.append({'index': index + 1, 'name': name, 'uids': uids, 'bindings': links})
    return result


# 返回按式神与队伍编号索引的绑定御魂，异常由调用方隔离。
def preset_equipment_bindings(player):
    config = equipment_preset_config(player)
    drawers, bindings = config.get('equipDrawer', []), config.get('equipDrawerYushe', [])
    if not isinstance(drawers, list) or not isinstance(bindings, list):
        raise ValueError('invalid equipment preset containers')
    result = {}
    for index, rows in enumerate(list(bindings)):
        for key in equipment_binding_keys(rows):
            if index >= len(drawers) or not isinstance(drawers[index], (list, tuple)):
                raise ValueError('equipment preset drawer is missing')
            uids = [preset_uid(uid) for uid in list(drawers[index])]
            if key in result and result[key] != uids:
                raise ValueError('conflicting equipment preset bindings')
            result[key] = uids
    return result


# 返回原名原序的预设与装备来源，消毒 AI 技能扩展字段防未知代理对象炸毁序列化。
def read_team_presets(player):
    info = getattr(player, 'prefab_info')
    if not isinstance(info, dict) or info.get('version') != 2:
        raise ValueError('unsupported team preset version')
    teams = info.get('prefab_teams')
    groups = info.get('prefab_team_groups')
    order = info.get('prefab_team_group_list')
    if not isinstance(teams, dict) or not isinstance(groups, dict) or not isinstance(order, list):
        raise ValueError('invalid team preset containers')
    equipment_error = None
    try:
        bindings = preset_equipment_bindings(player)
    except Exception as error:
        bindings, equipment_error = None, repr(error)
    result = {'groups': [], 'teams': [], 'equipmentError': equipment_error}
    text_like = string_types + (bytes,)
    for group_id in list(order):
        group = groups[group_id]
        if not isinstance(group.get('name'), text_like) or not isinstance(
            group.get('team_list'), list
        ):
            raise ValueError('invalid team preset group')
        team_ids = [preset_uid(uid) for uid in list(group['team_list'])]
        result['groups'].append(
            {'id': preset_uid(group_id), 'name': _preset_decode(group['name']), 'teamIds': team_ids}
        )
    for team_id, team in list(teams.items()):
        if not isinstance(team.get('name'), text_like) or not isinstance(
            team.get('hero_list'), list
        ):
            raise ValueError('invalid team preset row')
        hero_uids = [preset_uid(uid) for uid in list(team['hero_list'])]
        loadouts = {}
        for uid in hero_uids:
            if uid is None:
                continue
            key = (uid, preset_uid(team_id))
            has_preset = bindings is not None and key in bindings
            source = 'unknown' if bindings is None else ('preset' if has_preset else 'none')
            equips = None if bindings is None else (bindings[key] if has_preset else [])
            loadouts[uid] = {'source': source, 'uids': equips}
        row = {
            'id': preset_uid(team_id),
            'name': _preset_decode(team['name']),
            'heroUids': hero_uids,
            'onmyojiUid': preset_uid(team.get('yys_id')),
            'loadouts': loadouts,
            'onmyojiAiSkill': _preset_clean_ai(team.get('yys_ai_skill')),
            'heroAiSkills': _preset_clean_ai(team.get('hero_ai_skills')),
        }
        hunling = team.get('hunling_id')
        if 'hunling_id' in team and (
            hunling is None
            or isinstance(hunling, text_like)
            or type(hunling).__name__ == 'ObjectId'
        ):
            row['hunlingUid'] = preset_uid(hunling)
        result['teams'].append(row)
    return result
