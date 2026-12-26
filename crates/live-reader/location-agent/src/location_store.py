# -*- coding: utf-8 -*-
# 虚拟定位的“原位置”记录：按角色身份 (role_id, server_id) 隔离保存在游戏进程内，防同窗口切号串用。
import sys

STORE_ATTRIBUTE = '_zaiji_location_original'
MAX_STORED_IDENTITIES = 16


# 读取当前 Globals.player1 的角色身份 [role_id, server_id]，未就绪时返回 None。
def read_identity():
    player = getattr(sys.modules.get('Globals'), 'player1', None)
    if player is None:
        return None
    role_id = None
    for name in ('short_id', 'id'):
        candidate = getattr(player, name, None)
        if is_number(candidate) and is_finite(candidate) and candidate == int(candidate):
            role_id = int(candidate)
            break
    server_id = getattr(player, 'server_id', None)
    if (
        role_id is None
        or not is_number(server_id)
        or not is_finite(server_id)
        or server_id != int(server_id)
    ):
        return None
    return [role_id, int(server_id)]


def _normalize_identity_key(identity):
    if not isinstance(identity, (list, tuple)) or len(identity) != 2:
        return None
    try:
        return (int(identity[0]), int(identity[1]))
    except Exception:
        return None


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
