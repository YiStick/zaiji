# 读取账号资源、限时信息与名称诊断；由桥接入口嵌入同一 Python 作用域。

# resource_entry：合并实际资源与配置名称；返回条目，配置异常交给调用方记录。
# resource_id 为游戏编号，amount 为实际数量，config 为可缺失的游戏配置模块。
def resource_entry(resource_id, amount, config):
    # row 保留实际编号和数量；info、name 来自配置，不用于推断持有情况。
    row = {'id': scalar(resource_id), 'amount': scalar(amount)}
    info = config.data.get(resource_id) if config is not None else None
    name = info.get('name') if info else None
    if isinstance(name, string_types):
        row['name'] = name
        name_text = name.decode('utf-8', 'ignore') if isinstance(name, bytes) else name
        # 兼容游戏 Python 2.7 与 Ruff 格式器（不依赖会被剥离的 u'' 前缀）：从 UTF-8 字节解码出“限时”。
        if b'\xe9\x99\x90\xe6\x97\xb6'.decode('utf-8') in name_text:
            # desc、variant 是已核实的限时说明和版本标签。
            desc = info.get('desc')
            variant = info.get('nameDesc')
            if isinstance(desc, string_types):
                row['description'] = desc
            if isinstance(variant, string_types) and variant:
                row['variant'] = variant
    return row


# read_resources：读取 player 的资源，返回条目和诊断；主字典无效时抛错。
# 配置或稀有券查询失败不丢弃已读数量，不把未知值补成零。
def read_resources(player):
    # currency 为实际资源字典；缺失不能当成空背包。
    currency = getattr(player, 'currency')
    if not isinstance(currency, dict):
        raise TypeError('expected dict, got ' + type(currency).__name__)
    try:
        from com.data.cdata import currency as config
    except Exception:
        config = None
    # rows 是资源输出；diagnostic 只记录主字典名称解析状态，保持原诊断含义。
    rows = []
    diagnostic = {'config_loaded': config is not None, 'resolved': 0, 'errors': []}
    # frame_time_map 和 frame_expiry 保存游戏记录的 924 分类头像框到期时间。
    frame_time_map = getattr(player, 'common_currency_tlu', {})
    frame_expiry = frame_time_map.get('924', {}) if isinstance(frame_time_map, dict) else {}
    for key, value in currency.items():
        # row 即使没有配置名称也保留原始编号和数量。
        row = {'id': scalar(key), 'amount': scalar(value)}
        try:
            row = resource_entry(key, value, config)
            if 'name' in row:
                diagnostic['resolved'] += 1
        except Exception as error:
            if len(diagnostic['errors']) < 3:
                diagnostic['errors'].append(repr(error))
        # expiry 只采用游戏实际记录的正数，缺失不推断永久或过期。
        expiry = frame_expiry.get(str(key)) if isinstance(frame_expiry, dict) else None
        if isinstance(expiry, numeric_types) and not isinstance(expiry, bool) and expiry > 0:
            row['expiresAt'] = expiry
        rows.append(row)
    # present_ids 统一数字与字符串形式，避免已存在的稀有券被补读两次。
    present_ids = set(str(key) for key in currency)
    for target_id in (490017, 908702, 908703, 908740):
        if str(target_id) in present_ids:
            continue
        try:
            # amount 仅接受游戏接口返回的非负实际数值，布尔值不是数量。
            amount = player.getCurrency(target_id)
            if not isinstance(amount, numeric_types) or isinstance(amount, bool) or amount < 0:
                continue
            rows.append(resource_entry(target_id, amount, config))
        except Exception:
            pass
    return rows, diagnostic
