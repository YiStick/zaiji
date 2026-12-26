# 纯字典只读读取累计签到和鬼武达摩签到进度（严禁调用 entity_get_param 等游戏方法）。
import sys

try:
    _sign_int_types = (int, long)
except NameError:
    _sign_int_types = (int,)


def total_sign_days(player):
    """直接从 player.recordparam[ParamNameDef.ONCE_DAY_SIGN] 只读提取累计天数，缺失或非法返回 None。"""
    try:
        definitions = getattr(sys.modules.get('com.param_def'), 'ParamNameDef', None)
        key = getattr(definitions, 'ONCE_DAY_SIGN', None)
        records = getattr(player, 'recordparam', None)
        if key is None or not isinstance(records, dict):
            return None
        sign_info = records.get(key)
        total = sign_info.get('signtotal') if isinstance(sign_info, dict) else None
        return (
            total
            if isinstance(total, _sign_int_types) and not isinstance(total, bool) and total >= 0
            else None
        )
    except Exception:
        return None


def guiwu_sign_days(player):
    """读取鬼武达摩当前一轮的签到天数；数据不完整时保留未知。"""
    try:
        total = total_sign_days(player)
        records = getattr(player, 'recordparam', None)
        damo_info = records.get('guiwu_damo_info_dict') if isinstance(records, dict) else None
        if total is None or not isinstance(damo_info, dict):
            return None
        begin = damo_info.get('begin_sign')
        if (
            not isinstance(begin, _sign_int_types)
            or isinstance(begin, bool)
            or begin < 1500
            or total < begin
        ):
            return None
        return (total - begin) % 365
    except Exception:
        return None
