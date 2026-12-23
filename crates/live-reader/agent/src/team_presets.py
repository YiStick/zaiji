# 游戏队伍预设、契灵实例及式神御魂绑定读取，依赖主脚本的基础类型和通用函数。
# 直接读取 prefab_info 与 recordparam.ccs，不调用可能迁移或保存的配置 getter。


def preset_uid(value):
    """value 为实例编号；返回字符串，缺失保留 None，不将未知对象转为编号。"""
    if value is None or value == '':
        return None
    if isinstance(value, string_types) or type(value).__name__ == 'ObjectId':
        return str(value)
    raise ValueError('invalid preset instance identifier')


def selected_skill_ids(hero):
    """hero 为当前式神实例；返回游戏当前技能显示顺序，缺失保留 None。"""
    try:
        int_types = (int, long)
    except NameError:
        int_types = (int,)
    try:
        # selected 为已实读验证的当前技能编号，等级仍来自 skillList。
        selected = getattr(hero, 'selectSkills')
        if not isinstance(selected, (list, tuple)):
            return None
        if any(isinstance(uid, bool) or not isinstance(uid, int_types) for uid in selected):
            return None
        return list(selected)
    except Exception:
        return None


def equipment_preset_config(player):
    """player 为当前账号；只读返回游戏完整御魂方案库所在配置，不触发保存或迁移。"""
    import sys

    # config_key 来自宿主常量，实读值为 ccs，不调用带保存行为的 getUserConfig。
    parameter = sys.modules.get('com.param_def')
    config_key = getattr(getattr(parameter, 'ParamNameDef', None), 'CLIENT_CONFIG_SET', None)
    if config_key is None:
        raise ValueError('client config parameter is unavailable')
    config = player.recordparam.get(config_key)
    if not isinstance(config, dict):
        raise ValueError('client config set is unavailable')
    return config


def equipment_binding_keys(rows):
    """rows 为单条方案的队伍绑定；按原顺序产生式神与队伍实例编号。"""
    if not isinstance(rows, list):
        raise ValueError('invalid equipment preset bindings')
    for row in rows:
        if not isinstance(row, (list, tuple)) or len(row) != 2:
            raise ValueError('invalid equipment preset binding')
        # key 中的两个编号都必须存在，避免绑定到错误的队伍或成员。
        key = (preset_uid(row[0]), preset_uid(row[1]))
        if None in key:
            raise ValueError('equipment preset binding identifier is missing')
        yield key


def saved_soul_plans(player):
    """player 为当前账号；按方案库顺序导出已保存的配装，包括有名称的空配装。"""
    # config、drawers 为已载入的方案库；读取失败保留未知。
    config = equipment_preset_config(player)
    drawers = config.get('equipDrawer')
    if not isinstance(drawers, list):
        raise ValueError('saved soul plans are unavailable')
    # names、bindings 是各槽的可选元数据；缺失不会影响御魂方案的辨识。
    names = config.get('equipDrawerName')
    bindings = config.get('equipDrawerYushe')
    result = []
    for index, drawer in enumerate(drawers):
        if not isinstance(drawer, (list, tuple)) or len(drawer) > 6:
            raise ValueError('invalid saved soul plan')
        # uids 与 name 共同区分有名称的空方案和未使用的空白槽。
        uids = [preset_uid(value) for value in drawer]
        name = names[index] if isinstance(names, (list, tuple)) and index < len(names) else None
        name = name if isinstance(name, string_types) else None
        if not any(uids) and not (name and name.strip()):
            continue
        # links 为该槽的队伍绑定；损坏或缺失保留未知，不把独立方案误归到其他队伍。
        links = None
        if isinstance(bindings, list):
            try:
                rows = bindings[index] if index < len(bindings) else []
                links = [
                    {'heroUid': hero_uid, 'teamId': team_id}
                    for hero_uid, team_id in equipment_binding_keys(rows)
                ]
            except ValueError:
                links = None
        result.append(
            {
                'index': index + 1,
                'name': name,
                'uids': uids,
                'bindings': links,
            }
        )
    return result


def preset_equipment_bindings(player):
    """player 为当前账号；返回按式神与队伍编号索引的绑定御魂，异常由调用方隔离。"""
    # config 与独立方案占用读取共用同一游戏只读字段。
    config = equipment_preset_config(player)
    # drawers 与 bindings 下标一一对应，绑定项是 [式神编号, 队伍编号]。
    drawers = config.get('equipDrawer', [])
    bindings = config.get('equipDrawerYushe', [])
    if not isinstance(drawers, list) or not isinstance(bindings, list):
        raise ValueError('invalid equipment preset containers')
    result = {}
    for index, rows in enumerate(bindings):
        for key in equipment_binding_keys(rows):
            if index >= len(drawers) or not isinstance(drawers[index], (list, tuple)):
                raise ValueError('equipment preset drawer is missing')
            uids = [preset_uid(uid) for uid in drawers[index]]
            if key in result and result[key] != uids:
                raise ValueError('conflicting equipment preset bindings')
            result[key] = uids
    return result


def read_team_presets(player):
    """player 为当前账号；返回原名原序的预设与装备来源，不修改游戏对象。"""
    # info 为已验证的新版结构；旧字段为空不能代替此处的缺失或异常。
    info = getattr(player, 'prefab_info')
    if not isinstance(info, dict) or info.get('version') != 2:
        raise ValueError('unsupported team preset version')
    teams = info.get('prefab_teams')
    groups = info.get('prefab_team_groups')
    order = info.get('prefab_team_group_list')
    if not isinstance(teams, dict) or not isinstance(groups, dict) or not isinstance(order, list):
        raise ValueError('invalid team preset containers')
    # bindings 失败时保留未知；无绑定则明确无御魂，不读取当前装备。
    equipment_error = None
    try:
        bindings = preset_equipment_bindings(player)
    except Exception as error:
        bindings = None
        equipment_error = str(error)
    result = {'groups': [], 'teams': [], 'equipmentError': equipment_error}
    for group_id in order:
        group = groups[group_id]
        if not isinstance(group.get('name'), string_types) or not isinstance(
            group.get('team_list'), list
        ):
            raise ValueError('invalid team preset group')
        result['groups'].append(
            {
                'id': preset_uid(group_id),
                'name': group['name'],
                'teamIds': [preset_uid(uid) for uid in group['team_list']],
            }
        )
    for team_id, team in teams.items():
        if not isinstance(team.get('name'), string_types) or not isinstance(
            team.get('hero_list'), list
        ):
            raise ValueError('invalid team preset row')
        hero_uids = [preset_uid(uid) for uid in team['hero_list']]
        onmyoji_uid = preset_uid(team.get('yys_id'))
        loadouts = {}
        for uid in hero_uids:
            if uid is None:
                continue
            key = (uid, preset_uid(team_id))
            source = 'unknown' if bindings is None else 'none'
            equips = None if bindings is None else []
            if bindings is not None and key in bindings:
                source = 'preset'
                equips = bindings[key]
            loadouts[uid] = {'source': source, 'uids': equips}
        # row 保留原始队伍资料；阴阳师使用独立契灵实例，不加入式神御魂绑定。
        row = {
            'id': preset_uid(team_id),
            'name': team['name'],
            'heroUids': hero_uids,
            'onmyojiUid': onmyoji_uid,
            'loadouts': loadouts,
            'onmyojiAiSkill': team.get('yys_ai_skill'),
            'heroAiSkills': team.get('hero_ai_skills'),
        }
        # hunling 是预设保存的实例编号；缺失或未认识的结构保持未读取，而非无需契灵。
        hunling = team.get('hunling_id')
        if 'hunling_id' in team and (
            hunling is None
            or isinstance(hunling, string_types)
            or type(hunling).__name__ == 'ObjectId'
        ):
            row['hunlingUid'] = preset_uid(hunling)
        result['teams'].append(row)
    return result
