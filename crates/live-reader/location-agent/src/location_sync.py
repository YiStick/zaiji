# -*- coding: utf-8 -*-
# 虚拟定位的服务端同步与 Cocos 主线程安全调度包装器，闭包全局部绑定并与桥接器协同延迟回收 globals。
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


def run_on_main_thread_if_available(task_fn, timeout_sec=5.0, inflight_timeout_sec=None):
    """异线程下经 Cocos 主线程调度同步等待；超时安全移交 globals 清理权，杜绝悬空清空崩溃。"""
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

    inflight_wait = (
        inflight_timeout_sec
        if inflight_timeout_sec is not None
        else (18.0 if timeout_sec >= 1.0 else timeout_sec * 2.0)
    )
    done = threading.Event()
    lock = threading.Lock()
    state = {'started': False, 'cancelled': False, 'finished': False}
    box = [None, None]
    runtime_globals = globals()

    def _wrapped(
        _lock=lock,
        _state=state,
        _box=box,
        _task=task_fn,
        _done=done,
        _g=runtime_globals,
        _base_exc=BaseException,
    ):
        with _lock:
            if _state['cancelled']:
                return
            _state['started'] = True
        try:
            _box[0] = _task()
        except _base_exc as err:
            _box[1] = err
        finally:
            with _lock:
                _state['finished'] = True
                was_abandoned = _g.pop('__zaiji_async_inflight__', None) is not None
                should_clear = was_abandoned and ('__zaiji_script_done__' in _g)
            _done.set()
            if should_clear:
                _g.clear()

    perform(_wrapped)
    if not done.wait(timeout_sec):
        wait_inflight = False
        with lock:
            if not state['finished']:
                if state['started']:
                    wait_inflight = True
                else:
                    state['cancelled'] = True
                    return False, None
        if wait_inflight and not done.wait(inflight_wait):
            with lock:
                if not state['finished']:
                    runtime_globals['__zaiji_async_inflight__'] = True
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
