# 游戏快照基础字段的安全读取与序列化辅助函数。
# scalar：仅保留可序列化的基础类型；value 为待读取值。
def scalar(value):
    if value is None or isinstance(value, string_types + numeric_types + (bool,)):
        return value
    return None


# field：读取对象的基础字段；obj 为对象，key 为字段名。
def field(obj, key):
    try:
        return scalar(getattr(obj, key))
    except Exception:
        return None


# entry：批量读取字段；obj 为对象，keys 为字段名列表。
def entry(obj, keys):
    return dict((key, field(obj, key)) for key in keys)


# attributes：读取数值属性字典；obj 为御魂对象，key 为字段名。
def attributes(obj, key):
    try:
        value = getattr(obj, key)
        if not isinstance(value, dict):
            return None
        return dict(
            (k, v)
            for k, v in value.items()
            if isinstance(k, string_types)
            and isinstance(v, numeric_types)
            and not isinstance(v, bool)
        )
    except Exception:
        return None


# random_attr_rolls：读取御魂副属性的原始分次记录；任何异常均保留未知状态。
def random_attr_rolls(obj):
    try:
        # raw 是游戏副属性记录；rolls 只保留属性名称和对应数值。
        raw = getattr(obj, 'rattr')
        if not isinstance(raw, (list, tuple)):
            return None
        rolls = []
        for item in raw:
            if not isinstance(item, (list, tuple)) or len(item) != 2:
                return None
            key, value = item
            if (
                not isinstance(key, string_types)
                or not isinstance(value, numeric_types)
                or isinstance(value, bool)
            ):
                return None
            rolls.append([key, value])
        return rolls
    except Exception:
        return None


# skill_levels：解析式神技能编号与等级；hero 为角色实例。
def skill_levels(hero):
    try:
        # raw：游戏返回的技能等级容器。
        raw = getattr(hero, 'skillList')
    except Exception:
        return None
    if isinstance(raw, dict):
        pairs = list(raw.items())
    elif isinstance(raw, (list, tuple)):
        pairs = raw
    else:
        return None
    # result 保存解析结果；pairs 是可遍历的技能编号和等级。
    result = []
    for item in pairs:
        if not isinstance(item, (list, tuple)) or len(item) != 2:
            return None
        # skill_id 和 level 分别表示技能编号与当前等级。
        skill_id, level = scalar(item[0]), scalar(item[1])
        if skill_id is None or not isinstance(level, numeric_types) or isinstance(level, bool):
            return None
        result.append({'skill_id': skill_id, 'level': level})
    return result
