# 只读读取纸人手札中的「我的寄养记录」与「好友寄养记录」，支持 UTF-8/GBK 混合编码昵称解码。


def _zaiji_foster_text(value):
    """value 为游戏内字符串或字节串；逐串按 UTF-8 -> GBK -> replace 解码并去空白。"""
    try:
        text_types = (basestring,)
    except NameError:
        text_types = (str,)
    if isinstance(value, bytes):
        decoded = None
        for enc in ('utf-8', 'gbk'):
            try:
                decoded = value.decode(enc)
                break
            except Exception:
                pass
        if decoded is None:
            decoded = value.decode('utf-8', 'replace')
        value = decoded
    if not isinstance(value, text_types):
        return None
    text = value.strip()
    return text if text else None


def _zaiji_foster_uid_text(uid_val):
    """安全将好友 UID 转换为非空去空白文本键，拒绝布尔/空串并避免 Py2 对 unicode 调用 str() 报错。"""
    if uid_val is None or isinstance(uid_val, bool):
        return None
    if isinstance(uid_val, bytes):
        return _zaiji_foster_text(uid_val)
    try:
        text_types = (basestring,)
    except NameError:
        text_types = (str,)
    if isinstance(uid_val, text_types):
        stripped = uid_val.strip()
        return stripped if stripped else None
    num = _zaiji_foster_int(uid_val, 1)
    return str(num) if num is not None else None


def _zaiji_foster_int(value, minimum=0):
    """value 为待校验整数字段；拒绝布尔与越界值，无效时返回 None。"""
    try:
        integer_types = (int, long)
    except NameError:
        integer_types = (int,)
    if isinstance(value, bool) or not isinstance(value, integer_types):
        return None
    if value < minimum or value > 9007199254740991:
        return None
    return int(value)


def _zaiji_foster_friend_index():
    """汇总 com.FriendData 本地内存好友缓存，返回 uid -> {name, level} 映射。"""
    import sys

    module = sys.modules.get('com.FriendData')
    index = {}
    if module is None:
        return index
    for attr in (
        'friendDataList',
        'globalFriendDataList',
        'tempFriendDataList',
        'teamFriendDataList',
    ):
        items = getattr(module, attr, None)
        if not isinstance(items, (list, tuple)):
            continue
        for friend in list(items):
            uid = getattr(friend, 'uid', getattr(friend, 'id', None))
            if uid is None:
                continue
            key = _zaiji_foster_uid_text(uid)
            if not key or key in index:
                continue
            index[key] = {
                'name': _zaiji_foster_text(getattr(friend, 'name', None)),
                'level': _zaiji_foster_int(
                    getattr(friend, 'level', getattr(friend, 'lv', None)), 1
                ),
            }
    near = getattr(module, 'nearPlayerDataDict', None)
    if isinstance(near, dict):
        for uid, friend in list(near.items()):
            key = _zaiji_foster_uid_text(uid)
            if not key or key in index:
                continue
            index[key] = {
                'name': _zaiji_foster_text(getattr(friend, 'name', None)),
                'level': _zaiji_foster_int(
                    getattr(friend, 'level', getattr(friend, 'lv', None)), 1
                ),
            }
    return index


def _zaiji_foster_reward_amounts(raw_rewards):
    """解析单笔寄养的 hreward 列表，返回勾玉/体力/经验；缺省返回 None，结构损坏时抛错。"""
    if raw_rewards is None:
        return None, None, None
    if not isinstance(raw_rewards, (list, tuple)):
        raise TypeError('hreward is not a sequence')
    totals = {}
    for pair in list(raw_rewards):
        if not isinstance(pair, (list, tuple)) or len(pair) != 2:
            raise ValueError('hreward entry is not a 2-element pair')
        rid = _zaiji_foster_int(pair[0], 1)
        amt = _zaiji_foster_int(pair[1], 0)
        if rid is None or amt is None:
            raise ValueError('hreward entry contains invalid id or amount')
        totals[rid] = totals.get(rid, 0) + amt
    return totals.get(900002), totals.get(900003), totals.get(900015)


def _zaiji_parse_foster_list(shrine, key, uid_field, friend_index, card_table, include_rewards):
    """解析纸人手札单个分类的 recent_info 列表并按时间倒序排列；单条损坏整组抛错防折叠为空列表。"""
    entry = shrine.get(key)
    if entry is None:
        entry = shrine.get(int(key))
    if entry is None:
        return []
    if not isinstance(entry, dict):
        raise TypeError('papaerman_shrine_data[%s] is not a dict' % key)
    work = entry.get('work')
    if work is None:
        return []
    if not isinstance(work, dict):
        raise TypeError('papaerman_shrine_data[%s].work is not a dict' % key)
    raw_list = work.get('recent_info')
    if raw_list is None:
        return []
    if not isinstance(raw_list, (list, tuple)):
        raise TypeError('recent_info is not a sequence')
    rows = []
    for row in list(raw_list):
        if not isinstance(row, dict):
            raise TypeError('recent_info item is not a dict')
        uid_val = row.get(uid_field)
        ts = _zaiji_foster_int(row.get('t'), 1)
        if uid_val is None or ts is None:
            raise ValueError('recent_info item missing %s or valid timestamp' % uid_field)
        uid = _zaiji_foster_uid_text(uid_val)
        if not uid:
            raise ValueError('recent_info item has blank %s' % uid_field)
        friend = friend_index.get(uid)
        card_id = _zaiji_foster_int(row.get('card_item'), 1)
        raw_cfg = (
            card_table.get(card_id)
            if (isinstance(card_table, dict) and card_id is not None)
            else None
        )
        card_cfg = raw_cfg if isinstance(raw_cfg, dict) else None
        item = {
            'uid': uid,
            'name': friend['name'] if friend else None,
            'level': friend['level'] if friend else None,
            'timestamp': ts,
            'card_item_id': card_id,
            'card_name': _zaiji_foster_text(card_cfg.get('name')) if card_cfg else None,
            'card_star': _zaiji_foster_int(card_cfg.get('star'), 1) if card_cfg else None,
        }
        if include_rewards:
            jade, energy, exp = _zaiji_foster_reward_amounts(row.get('hreward'))
            if jade is not None:
                item['jade'] = jade
            if energy is not None:
                item['energy'] = energy
            if exp is not None:
                item['exp'] = exp
        rows.append(item)
    rows.sort(key=lambda r: r['timestamp'], reverse=True)
    return rows


def read_foster_records(player):
    """player 为已登录角色；返回我的寄养记录与好友寄养记录，绝不调用游戏方法。"""
    import sys

    shrine = getattr(player, 'papaerman_shrine_data', None)
    if not isinstance(shrine, dict):
        raise ValueError('papaerman_shrine_data is missing or invalid')
    friend_index = _zaiji_foster_friend_index()
    jjcard_mod = sys.modules.get('com.data.cdata.JJCard')
    card_table = getattr(jjcard_mod, 'data', None) if jjcard_mod is not None else None
    return {
        'my_records': _zaiji_parse_foster_list(
            shrine, '4', 'frienduid', friend_index, card_table, True
        ),
        'friend_records': _zaiji_parse_foster_list(
            shrine, '5', '_id', friend_index, card_table, False
        ),
    }
