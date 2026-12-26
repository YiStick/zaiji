# 读取账号资源、限时信息与名称诊断；使用实时字典浅快照防并发迭代异常。


def resource_entry(resource_id, amount, config):
    """合并实际资源与配置名称；返回条目，配置异常交给调用方记录。"""
    row = {'id': scalar(resource_id), 'amount': scalar(amount)}
    info = config.data.get(resource_id) if config is not None else None
    raw_name = info.get('name') if info else None
    if isinstance(raw_name, string_types + (bytes,)):
        name_text = _decode_text_safe(raw_name)
        row['name'] = name_text
        if b'\xe9\x99\x90\xe6\x97\xb6'.decode('utf-8') in name_text:
            desc = info.get('desc')
            variant = info.get('nameDesc')
            if isinstance(desc, string_types + (bytes,)):
                row['description'] = _decode_text_safe(desc)
            if isinstance(variant, string_types + (bytes,)):
                variant_text = _decode_text_safe(variant)
                if variant_text:
                    row['variant'] = variant_text
    return row


def read_resources(player):
    """读取 player 的资源，返回条目和诊断；主字典无效时抛错。"""
    currency = getattr(player, 'currency')
    if not isinstance(currency, dict):
        raise TypeError('expected dict, got ' + type(currency).__name__)
    try:
        from com.data.cdata import currency as config
    except Exception:
        config = None
    rows = []
    diagnostic = {'config_loaded': config is not None, 'resolved': 0, 'errors': []}
    frame_time_map = getattr(player, 'common_currency_tlu', {})
    frame_expiry = frame_time_map.get('924', {}) if isinstance(frame_time_map, dict) else {}
    # 一次性拷贝 currency 键值对浅快照，消除 GIL 切换期间主线程增删键引发的迭代崩溃。
    currency_items = list(currency.items())
    for key, value in currency_items:
        row = {'id': scalar(key), 'amount': scalar(value)}
        key_str = _safe_key_text(key)
        try:
            row = resource_entry(key, value, config)
            if 'name' in row:
                diagnostic['resolved'] += 1
        except Exception as error:
            if len(diagnostic['errors']) < 3:
                diagnostic['errors'].append(repr(error))
        expiry = frame_expiry.get(key_str) if isinstance(frame_expiry, dict) else None
        if _is_finite_num(expiry) and expiry > 0:
            row['expiresAt'] = expiry
        rows.append(row)
    present_ids = set(_safe_key_text(key) for key, _ in currency_items)
    for target_id in (490017, 908702, 908703, 908740):
        if str(target_id) in present_ids:
            continue
        try:
            amount = player.getCurrency(target_id)
            if not _is_finite_num(amount) or amount < 0:
                continue
            rows.append(resource_entry(target_id, amount, config))
        except Exception:
            pass
    return rows, diagnostic
