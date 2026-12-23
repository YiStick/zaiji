# -*- coding: utf-8 -*-
# 虚拟定位的“原位置”记录：保存在游戏进程内（sys 模块属性），客户端重启或 PID 复用都不会丢失或串号，
# 游戏进程退出即消失，与“游戏退出后虚拟定位结束”一致。由 lib.rs 的 concat! 排在 location.py 之前。
import sys

# 记录的属性名；值为 {属性名: 坐标记录或 None}，即首次应用前游戏内的真实定位。
STORE_ATTRIBUTE = '_zaiji_location_original'


def get_original():
    # 返回首次应用前保存的原值；没有记录返回 None。
    return getattr(sys, STORE_ATTRIBUTE, None)


def keep_original(current):
    # 首次应用成功后保存 current；已有记录则保持不变，返回当前生效的原值。
    stored = get_original()
    if stored is None:
        stored = current
        setattr(sys, STORE_ATTRIBUTE, stored)
    return stored


def clear_original():
    # 还原成功后清除记录，下一次应用重新记录真实定位。
    if hasattr(sys, STORE_ATTRIBUTE):
        delattr(sys, STORE_ATTRIBUTE)
