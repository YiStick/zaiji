# 读取游戏历史收录的式神类型编号；由 lib.rs 在主流程前嵌入，不调用游戏方法。
# 来源为图鉴实际引用的 ParamNameDef.HERO_HISTORY，当前对应 recordparam['hh']。
import sys


def read_collected_hero_ids(player):
    """player 为已定位角色；返回完整去重的历史类型编号，缺失或损坏时抛错。"""
    # integer_types 兼容宿主整数；max_safe_id 保证 JSON 编号可由前端精确表示。
    try:
        integer_types = (int, long)
    except NameError:
        integer_types = (int,)
    max_safe_id = 9007199254740991
    # definitions、parameter 取当前游戏定义，不硬编码可能变化的缩写。
    definitions = getattr(sys.modules.get('com.param_def'), 'ParamNameDef', None)
    parameter = getattr(definitions, 'HERO_HISTORY', None)
    if parameter is None:
        raise ValueError('HERO_HISTORY parameter is not loaded')
    # records、history 只查看已核实的历史记录，不能用当前持有集合代替缺失值。
    records = getattr(player, 'recordparam')
    if not isinstance(records, dict) or parameter not in records:
        raise ValueError('HERO_HISTORY is missing from recordparam')
    history = records[parameter]
    if not isinstance(history, (list, tuple)):
        raise TypeError('HERO_HISTORY is not a sequence')
    # collected 逐条校验后才返回，不能在坏记录出现时给出部分成功结果。
    collected = set()
    for hero_id in history:
        if (
            isinstance(hero_id, bool)
            or not isinstance(hero_id, integer_types)
            or hero_id <= 0
            or hero_id > max_safe_id
        ):
            raise ValueError('HERO_HISTORY contains an invalid hero type id')
        collected.add(hero_id)
    return sorted(collected)
