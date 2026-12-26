# 8 大只读数据采集域（profile/resources/shikigami/souls/presets/realm/cosmetics/activity）独立分片。
import sys

try:
    _domain_int_types = (int, long)
except NameError:
    _domain_int_types = (int,)


def _non_neg_int(val):
    return (
        val
        if isinstance(val, _domain_int_types) and not isinstance(val, bool) and val >= 0
        else None
    )


# 采集角色签到、风姿度、个人斗技分、头像框与历史图鉴收录。
def read_profile_domain(player, result, errors):
    result['player']['signTotal'] = total_sign_days(player)
    try:
        result['player']['gracefulScore'] = _non_neg_int(
            player.recordparam.get('fengzibaiwu_info', {}).get('score')
        )
    except Exception:
        result['player']['gracefulScore'] = None
    result['player']['pvpScore'] = _non_neg_int(field(player, 'pvp_score'))
    try:
        result['player'].update(read_player_avatar(player))
    except Exception as e:
        errors['avatar'] = repr(e)
    try:
        result['collected_hero_ids'] = read_collected_hero_ids(player)
    except Exception as e:
        result['collected_hero_ids'] = None
        errors['collected_hero_ids'] = repr(e)


# 读取御魂方案占用集合，并在激活 presets 域时写入 soul_plans 与 team_presets。
def read_presets_domain(player, result, errors, emit_presets):
    planned_souls = None
    try:
        plans = saved_soul_plans(player)
        planned_souls = {uid for plan in plans for uid in plan['uids'] if uid is not None}
        if emit_presets:
            result['soul_plans'] = plans
    except Exception as e:
        if emit_presets:
            result['soul_plans'] = None
            errors['soul_plans'] = repr(e)
    if emit_presets:
        try:
            result['team_presets'] = read_team_presets(player)
            if result['team_presets']['equipmentError'] is not None:
                errors['team_preset_equipment'] = result['team_presets']['equipmentError']
        except Exception as e:
            result['team_presets'] = None
            errors['team_presets'] = repr(e)
    return planned_souls


# 采集独立契灵实例与当前持有的式神/阴阳师面板技能列表。
def read_shikigami_domain(player, result, errors):
    try:
        logic = getattr(player, 'hunling_logic')
        souls = logic.get('souls') if isinstance(logic, dict) else None
        if not isinstance(souls, dict):
            raise TypeError('hunling_logic.souls is not a dictionary')
        base = sys.modules.get('com.data.cdata.hunling_base')
        result['hunlings'] = []
        for uid, item in list(souls.items()):
            if not isinstance(item, dict):
                raise TypeError('invalid hunling instance')
            row = dict(
                (k, scalar(item.get(k))) for k in ('id', 'lv', 'star', 'shiny', 'lock', 'mark_gid')
            )
            row['uid'] = _safe_key_text(uid)
            marks = item.get('marks')
            row['marks'] = (
                [scalar(mark) for mark in list(marks)] if isinstance(marks, (list, tuple)) else None
            )
            try:
                detail = base.data.get(item.get('id')) if base is not None else None
                name = detail.get('name') if detail else None
                row['name'] = (
                    _decode_text_safe(name) if isinstance(name, string_types + (bytes,)) else None
                )
            except Exception:
                row['name'] = None
            result['hunlings'].append(row)
    except Exception as e:
        result['hunlings'] = None
        errors['hunlings'] = repr(e)

    hero_keys = ('uid', 'heroUid', 'heroId', 'name', 'level', 'star', 'rarity', 'awake', 'lock')
    try:
        collection = getattr(player, 'heroes')
        if not isinstance(collection, dict):
            raise TypeError('expected dict, got ' + type(collection).__name__)
        rows = []
        for item in list(collection.values()):
            row = entry(item, hero_keys)
            row['skills'] = skill_levels(item)
            row['selectedSkillIds'] = selected_skill_ids(item)
            if row.get('heroId') == 499:
                row['guiwuSignDays'] = guiwu_sign_days(player)
            rows.append(row)
        result['heroes'] = rows
    except Exception as e:
        result['heroes'] = None
        errors['heroes'] = repr(e)


# 采集背包与已穿戴御魂实例、主副属性强化次数及方案占用态。
def read_souls_domain(player, result, errors, planned_souls):
    soul_keys = 'uid equipId itemId suitId name strongLevel lock inHero love garbage'.split()
    try:
        collection = getattr(player, 'inventory')
        if not isinstance(collection, dict):
            raise TypeError('expected dict, got ' + type(collection).__name__)
        rows = []
        for item in list(collection.values()):
            row = entry(item, soul_keys)
            row['baseAttrs'] = attributes(item, 'baseAttrDict')
            row['randomAttrs'] = attributes(item, 'randomAttrDict')
            row['randomAttrRolls'] = random_attr_rolls(item)
            row['singleAttr'] = field(item, 'single_attr')
            in_plan = None
            if planned_souls is not None and row['uid'] is not None:
                try:
                    in_plan = preset_uid(row['uid']) in planned_souls
                except ValueError:
                    in_plan = None
            row['inPlan'] = in_plan
            rows.append(row)
        result['souls'] = rows
    except Exception as e:
        result['souls'] = None
        errors['souls'] = repr(e)


# 采集货币、常用资源道具与式神契约书碎片。
def read_resources_domain(player, result, errors):
    try:
        result['items'], result['item_names_diagnostic'] = read_resources(player)
    except Exception as e:
        result['items'] = None
        errors['items'] = repr(e)


# 采集结界卡库存、待领取寄养累计收益与纸人手札寄养记录。
def read_realm_domain(player, result, errors):
    try:
        result['unclaimed_foster_reward'] = read_foster_income(player)
    except Exception as e:
        result['unclaimed_foster_reward'] = None
        errors['unclaimed_foster_reward'] = repr(e)
    try:
        result['foster_records'] = read_foster_records(player)
    except Exception as e:
        result['foster_records'] = None
        errors['foster_records'] = repr(e)
    try:
        cards = getattr(player, 'myJiejieCardDataDict')
        if not isinstance(cards, dict):
            raise TypeError('expected dict, got ' + type(cards).__name__)
        result['realm_cards'] = []
        for card_uid, card in list(cards.items()):
            row = {
                'uid': scalar(card_uid),
                'itemId': field(card, 'itemid'),
                'duration': field(card, 'totalTime'),
            }
            if row['uid'] is None or row['itemId'] is None:
                raise ValueError('结界卡实例缺少编号')
            result['realm_cards'].append(row)
    except Exception as e:
        result['realm_cards'] = None
        errors['realm_cards'] = repr(e)


# 分块独立采集成就点数与角色空间徽章，单侧未加载不抹除另一侧已读数据。
def read_cosmetics_domain(player, result, errors):
    honor_errors = []
    try:
        result['achievements'] = read_achievements(player)
    except Exception as e:
        result['achievements'] = None
        honor_errors.append('achievements: ' + repr(e))
    try:
        result['badges'] = read_badges(player)
    except Exception as e:
        result['badges'] = None
        honor_errors.append('badges: ' + repr(e))
    if honor_errors:
        errors['honors'] = '; '.join(honor_errors)


# 采集游戏内活动日历公共时间表。
def read_activity_domain(result, errors):
    try:
        result['activity_calendar'] = read_activity_calendar()
    except Exception as e:
        result['activity_calendar'] = None
        errors['activity_calendar'] = repr(e)
