# -*- coding: utf-8 -*-
# 虚拟定位的服务端同步：在本地缓存写入或还原校验通过后，调用游戏自身的 sync_self_pos 上报坐标。
# 由 lib.rs 的 concat! 排在 location.py 之前；仅在 apply/restore 成功后执行，probe/status 不调用。
import sys


def pick_sync_coordinate(action, current, target):
    # action 为 apply 时直接使用目标 (纬度, 经度)；restore 时按 jj_self_pos -> win32_pos -> login_lbs_king_location 取原坐标。
    if action == 'apply' and target is not None:
        return [target[0], target[1]]
    pair = (
        current.get('jj_self_pos')
        or current.get('win32_pos')
        or current.get('login_lbs_king_location')
    )
    return to_lat_lng(pair)


def sync_server(action, current, target):
    # 调用 Globals.player1.sync_self_pos([纬度, 经度])，返回 (是否已调用成功, 失败原因或 None)。
    # 失败不回滚已通过校验的本地缓存，交由客户端提示用户。
    pos = pick_sync_coordinate(action, current, target)
    if pos is None:
        return False, 'no-coordinate'
    player = getattr(sys.modules.get('Globals'), 'player1', None)
    sync = getattr(player, 'sync_self_pos', None)
    if not callable(sync):
        return False, 'missing sync_self_pos'
    try:
        sync(pos)
        return True, None
    except Exception as error:
        return False, type(error).__name__ + ': ' + repr(error)
