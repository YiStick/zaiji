# -*- coding: utf-8 -*-
# 虚拟定位的服务端同步与 Cocos 主线程安全调度包装器，消除异线程直接调用引擎 RPC 风险。
import sys
import threading


def _is_on_main_thread():
    cur = threading.current_thread()
    main_fn = getattr(threading, 'main_thread', None)
    if callable(main_fn):
        return cur is main_fn()
    main_cls = getattr(threading, '_MainThread', None)
    if main_cls is not None:
        return isinstance(cur, main_cls)
    return getattr(cur, 'name', '') == 'MainThread'


def run_on_main_thread_if_available(task_fn, timeout_sec=3.0):
    """若宿主暴露 Cocos 主线程调度器且当前在异线程，则派发到主线程同步等待；超时返回 (False, None)。"""
    if _is_on_main_thread():
        return True, task_fn()
    cc_mod = sys.modules.get('cc')
    director_cls = getattr(cc_mod, 'Director', None) if cc_mod is not None else None
    get_inst = getattr(director_cls, 'getInstance', None) if director_cls is not None else None
    director = get_inst() if callable(get_inst) else None
    get_sched = getattr(director, 'getScheduler', None) if director is not None else None
    scheduler = get_sched() if callable(get_sched) else None
    perform = getattr(scheduler, 'performFunctionInCocosThread', None)
    if not callable(perform):
        return True, task_fn()

    done = threading.Event()
    lock = threading.Lock()
    state = {'started': False, 'cancelled': False}
    box = [None, None]

    def _wrapped():
        with lock:
            if state['cancelled']:
                return
            state['started'] = True
        try:
            box[0] = task_fn()
        except Exception as err:
            box[1] = err
        finally:
            done.set()

    perform(_wrapped)
    if not done.wait(timeout_sec):
        wait_inflight = False
        with lock:
            if state['started']:
                wait_inflight = True
            else:
                state['cancelled'] = True
        if not wait_inflight or not done.wait(timeout_sec):
            return False, None
    if box[1] is not None:
        raise box[1]
    return True, box[0]


def pick_sync_coordinate(action, current, target):
    if action == 'apply' and target is not None:
        return [target[0], target[1]]
    pair = (
        current.get('jj_self_pos')
        or current.get('win32_pos')
        or current.get('login_lbs_king_location')
    )
    return to_lat_lng(pair)


def sync_server(action, current, target, skip_sync=False):
    """在主线程（或校验完成后）调用 Globals.player1.sync_self_pos([纬度, 经度])。"""
    if skip_sync:
        return False, 'skipped'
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
