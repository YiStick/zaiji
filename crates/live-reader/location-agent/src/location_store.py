# -*- coding: utf-8 -*-
# 虚拟定位的“原位置”记录：强制核验 ClientAvatar 正整数身份 (role_id, server_id)，防切号过渡态串用。
import sys

STORE_ATTRIBUTE = '_zaiji_location_original'
MAX_STORED_IDENTITIES = 16


def _positive_identity_int(value):
    """仅接受非布尔的有限正整数（> 0），拦截切号/登录过渡态的 0、负数或非数值字段。"""
    if not is_number(value) or not is_finite(value) or value != int(value):
        return None
    parsed = int(value)
    return parsed if parsed > 0 else None


# 读取当前已就绪 ClientAvatar 的角色身份 [role_id, server_id]，未登录或过渡态返回 None。
def read_identity():
    player = getattr(sys.modules.get('Globals'), 'player1', None)
    if type(player).__name__ != 'ClientAvatar':
        return None
    role_id = None
    for name in ('short_id', 'id'):
        role_id = _positive_identity_int(getattr(player, name, None))
        if role_id is not None:
            break
    server_id = _positive_identity_int(getattr(player, 'server_id', None))
    if role_id is None or server_id is None:
        return None
    return [role_id, server_id]


def _normalize_identity_key(identity):
    if not isinstance(identity, (list, tuple)) or len(identity) != 2:
        return None
    role_id = _positive_identity_int(identity[0])
    server_id = _positive_identity_int(identity[1])
    if role_id is None or server_id is None:
        return None
    return (role_id, server_id)


def _load_identity_entries():
    """读取有序 [(key_tuple, current_dict), ...] 列表，保证 Python 2.7 与 3 下淘汰顺序一致。"""
    raw = getattr(sys, STORE_ATTRIBUTE, None)
    if not isinstance(raw, list):
        return []
    return [
        (item[0], item[1])
        for item in list(raw)
        if isinstance(item, tuple)
        and len(item) == 2
        and isinstance(item[0], tuple)
        and len(item[0]) == 2
        and isinstance(item[1], dict)
    ]


def get_original(identity):
    """按当前角色身份返回首次应用前保存的原坐标字典；无该角色记录时返回 None。"""
    key = _normalize_identity_key(identity)
    if key is None:
        return None
    for k, val in _load_identity_entries():
        if k == key:
            return val
    return None


def keep_original(identity, current):
    """首次对指定角色应用成功后保存 current；已有该角色记录则保持不变，超出 16 个角色时按序淘汰最早项。"""
    key = _normalize_identity_key(identity)
    if key is None:
        return current
    entries = _load_identity_entries()
    for k, val in entries:
        if k == key:
            return val
    entries.append((key, current))
    if len(entries) > MAX_STORED_IDENTITIES:
        entries = entries[-MAX_STORED_IDENTITIES:]
    setattr(sys, STORE_ATTRIBUTE, entries)
    return current


def clear_original(identity):
    """还原指定角色成功后仅清除该角色的原坐标记录；全部清空后移除模块属性。"""
    key = _normalize_identity_key(identity)
    if key is None or not hasattr(sys, STORE_ATTRIBUTE):
        return
    entries = [(k, val) for k, val in _load_identity_entries() if k != key]
    if entries:
        setattr(sys, STORE_ATTRIBUTE, entries)
    else:
        delattr(sys, STORE_ATTRIBUTE)
