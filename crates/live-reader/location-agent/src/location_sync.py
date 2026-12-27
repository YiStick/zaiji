# -*- coding: utf-8 -*-
# 虚拟定位的服务端同步与主线程安全调度包装器：无已核实调度器时异线程严格 Fail-Closed，零 import threading 泄漏。
import sys
import time

try:
    import thread as _raw_thread
except ImportError:
    import _thread as _raw_thread


def _format_sync_exc(exc_type, exc_val):
    """兼容 Python 2.7 旧式类实例与标准 BaseException 的异常文本格式化。"""
    target = exc_val if exc_val is not None else exc_type
    cls = getattr(exc_val, '__class__', None) if exc_val is not None else None
    name = getattr(cls or exc_type, '__name__', 'Error')
    return name + ': ' + repr(target)


def _is_on_main_thread():
    """基于 C 内置 get_ident 与已加载 threading 字典只读比对主线程，绝不调用 current_thread 创建 _DummyThread。"""
    cur_ident = _raw_thread.get_ident()
    tmod = sys.modules.get('threading')
    tdict = getattr(tmod, '__dict__', None) if tmod is not None else None
    if not isinstance(tdict, dict):
        return False
    main_obj = tdict.get('_main_thread')
    if main_obj is not None:
        main_ident = getattr(main_obj, '_ident', getattr(main_obj, 'ident', None))
        return main_ident is not None and cur_ident == main_ident
    active = tdict.get('_active')
    main_cls = tdict.get('_MainThread')
    if isinstance(active, dict):
        for ident, tobj in list(active.items()):
            if (main_cls is not None and isinstance(tobj, main_cls)) or (
                getattr(tobj, 'name', '') == 'MainThread'
            ):
                return cur_ident == ident
    return False


def _wait_finished(lock, state, timeout_sec):
    """使用原生底层锁轮询等待主线程回调完成，零依赖 threading.Event。"""
    deadline = time.time() + max(0.0, float(timeout_sec))
    while True:
        with lock:
            if state['finished']:
                return True
        remaining = deadline - time.time()
        if remaining <= 0:
            with lock:
                return bool(state['finished'])
        time.sleep(min(0.002, remaining))


def run_on_main_thread_if_available(task_fn, timeout_sec=5.0, inflight_timeout_sec=None):
    """异线程经主线程调度器同步等待；若宿主无已核实主线程调度入口则立即 Fail-Closed 拒绝执行。"""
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
        return False, 'scheduler-unavailable'

    inflight_wait = (
        inflight_timeout_sec
        if inflight_timeout_sec is not None
        else (18.0 if timeout_sec >= 1.0 else timeout_sec * 2.0)
    )
    lock = _raw_thread.allocate_lock()
    state = {'started': False, 'cancelled': False, 'finished': False}
    box = [None, None]
    runtime_globals = globals()

    def _wrapped(
        _lock=lock,
        _state=state,
        _box=box,
        _task=task_fn,
        _g=runtime_globals,
        _sys=sys,
        _true=True,
    ):
        with _lock:
            if _state['cancelled']:
                return
            _state['started'] = _true
        try:
            _box[0] = _task()
        except:  # noqa: E722
            _box[1] = _sys.exc_info()[:2]
        finally:
            with _lock:
                _state['finished'] = _true
                was_abandoned = _g.pop('__zaiji_async_inflight__', None) is not None
                should_clear = was_abandoned and ('__zaiji_script_done__' in _g)
            if should_clear:
                _g.clear()

    perform(_wrapped)
    if not _wait_finished(lock, state, timeout_sec):
        wait_inflight = False
        with lock:
            if not state['finished']:
                if state['started']:
                    wait_inflight = True
                else:
                    state['cancelled'] = True
                    return False, None
        if wait_inflight and not _wait_finished(lock, state, inflight_wait):
            with lock:
                if not state['finished']:
                    runtime_globals['__zaiji_async_inflight__'] = True
                    return False, None
    if box[1] is not None:
        exc_type, exc_val = box[1]
        if isinstance(exc_val, BaseException):
            raise exc_val
        raise RuntimeError(_format_sync_exc(exc_type, exc_val))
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
    """在已核实的主线程上下文内调用 Globals.player1.sync_self_pos([纬度, 经度])。"""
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
    except:  # noqa: E722
        exc_type, exc_val = sys.exc_info()[:2]
        if isinstance(exc_val, (KeyboardInterrupt, SystemExit)):
            raise
        return False, _format_sync_exc(exc_type, exc_val)
