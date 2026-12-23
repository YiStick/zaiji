# 读取累计签到和鬼武达摩签到进度。
try:
    _sign_int_types = (int, long)
except NameError:
    _sign_int_types = (int,)


# total_sign_days：从游戏签到记录读取累计天数，缺失或无效时保留未知。
def total_sign_days(player):
    try:
        from com.param_def import ParamNameDef

        # sign_info 是签到记录；total 是实际累计签到天数。
        sign_info = player.entity_get_param(ParamNameDef.ONCE_DAY_SIGN)
        total = sign_info.get('signtotal') if isinstance(sign_info, dict) else None
        return (
            total
            if isinstance(total, _sign_int_types) and not isinstance(total, bool) and total >= 0
            else None
        )
    except Exception:
        return None


# guiwu_sign_days：读取鬼武达摩当前一轮的签到天数；数据不完整时保留未知。
def guiwu_sign_days(player):
    try:
        # total 是累计签到天数；damo_info 是鬼武达摩起始签到记录。
        total = total_sign_days(player)
        damo_info = getattr(player, 'recordparam', {}).get('guiwu_damo_info_dict')
        if total is None or not isinstance(damo_info, dict):
            return None
        # begin 是进度起点，不使用自然日估算。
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
