# -*- coding: utf-8 -*-
# 虚拟定位：主线程安全读写游戏进程内定位缓存、按角色身份隔离原值并原子写出标准 JSON。
import json
import os
import sys

LOCATION_TARGETS = (
    ('win32_pos', 'module.jiejie.MapManager', 'MapManager'),
    ('login_lbs_king_location', 'module.lbs_king.LbsKingLogic', 'LbsKingLogic'),
    ('jj_self_pos', 'com.JiejieData', 'JiejieData'),
)
MAP_MODULE = ('module.jiejie.MapManager', 'MapManager')
TIMER_ATTRIBUTE = 'getRealLocation_timer'
CALLBACK_ATTRIBUTE = 'getRealLocation_callback'


def find_holder(module_name, class_name, attribute):
    module = sys.modules.get(module_name)
    if module is None:
        return None
    for candidate in (module, getattr(module, class_name, None)):
        if candidate is not None and hasattr(candidate, attribute):
            return candidate
    return None


def locate():
    found, missing = {}, []
    checks = list(LOCATION_TARGETS) + [
        (TIMER_ATTRIBUTE, MAP_MODULE[0], MAP_MODULE[1]),
        (CALLBACK_ATTRIBUTE, MAP_MODULE[0], MAP_MODULE[1]),
    ]
    for attribute, module_name, class_name in checks:
        holder = find_holder(module_name, class_name, attribute)
        if holder is None:
            missing.append(module_name + '.' + attribute)
        else:
            found[attribute] = holder
    return found, missing


def snapshot(found):
    values, errors = {}, {}
    for attribute, _module, _class in LOCATION_TARGETS:
        if attribute not in found:
            continue
        try:
            values[attribute] = read_pair(getattr(found[attribute], attribute))
        except ValueError as error:
            errors[attribute] = str(error)
    return values, errors


def is_fetching_location(found):
    return not (
        getattr(found[TIMER_ATTRIBUTE], TIMER_ATTRIBUTE) == 0
        and getattr(found[CALLBACK_ATTRIBUTE], CALLBACK_ATTRIBUTE) is None
    )


# 逐项写入后回读校验（同时检查 after_errors 防 None 目标假成功）；任何异常整组回滚。
def write_values(found, wanted):
    before, _before_errors = snapshot(found)
    failed = []
    for attribute, pair in list(wanted.items()):
        try:
            setattr(found[attribute], attribute, to_game_value(pair))
        except Exception as error:
            failed.append(attribute + ': ' + repr(error))
    after, after_errors = snapshot(found)
    failed += [
        name
        for name, pair in list(wanted.items())
        if name in after_errors or name not in after or not same_pair(after[name], pair)
    ]
    if failed:
        for attribute, pair in list(before.items()):
            try:
                setattr(found[attribute], attribute, to_game_value(pair))
            except Exception as error:
                failed.append('rollback ' + attribute + ': ' + repr(error))
    return failed


def _execute_mutation(action, identity, order, request):
    if read_identity() != identity:
        return {'status': 'character-changed', 'identity': read_identity()}
    found, missing = locate()
    if missing:
        return {'status': 'unsupported', 'missing': missing, 'identity': identity}
    current, errors = snapshot(found)
    if errors:
        return {'status': 'unsupported-format', 'errors': errors, 'identity': identity}
    if is_fetching_location(found):
        return {'status': 'busy', 'identity': identity}
    target = None
    if action == 'apply':
        target = valid_coordinate(request)
        if target is None:
            return {'status': 'bad-request'}
        wanted = dict(
            (name, build_pair(current[name], target[0], target[1], order)) for name in current
        )
    else:
        in_proc = get_original(identity)
        wanted = in_proc if in_proc is not None else request.get('original')
        if wanted is None:
            return {'status': 'no-record', 'identity': identity}
        if not isinstance(wanted, dict) or set(wanted) != set(current):
            return {'status': 'bad-request'}
        if in_proc is None and not all(valid_restore_pair(pair) for pair in wanted.values()):
            return {'status': 'bad-request'}
    failed = write_values(found, wanted)
    if failed:
        return {'status': 'verify-failed', 'failed': failed, 'identity': identity}
    result = {'status': 'ok', 'identity': identity, 'errors': errors}
    if action == 'apply':
        result['original'] = keep_original(identity, current)
    else:
        clear_original(identity)
    result['restorable'] = get_original(identity) is not None
    result['current'], _after_err = snapshot(found)
    synced, sync_error = sync_server(
        action, result['current'], target, bool(request.get('skip_sync'))
    )
    result['synced'] = synced
    if sync_error:
        result['sync_error'] = sync_error
    return result


def run(request):
    action = request.get('action')
    if action not in ('probe', 'apply', 'restore', 'status'):
        return {'status': 'bad-request'}
    found, missing = locate()
    if missing:
        return {'status': 'unsupported', 'missing': missing}
    identity = read_identity()
    if identity is None:
        return {'status': 'not-ready'}
    expected = request.get('identity')
    if action in ('apply', 'restore', 'status') and expected is not None and expected != identity:
        return {'status': 'character-changed', 'identity': identity}
    current, errors = snapshot(found)
    busy = is_fetching_location(found)
    result = {
        'status': 'ok',
        'identity': identity,
        'current': current,
        'errors': errors,
        'restorable': get_original(identity) is not None,
    }
    if action == 'probe':
        return result
    raw_order = request.get('order')
    if raw_order is not None and raw_order not in ('lat_lng', 'lng_lat'):
        return {'status': 'bad-request'}
    order = raw_order or DEFAULT_ORDER
    if action == 'status':
        result['matches'] = matches_target(current, errors, valid_coordinate(request), order)
        return result
    if errors:
        return {'status': 'unsupported-format', 'errors': errors, 'identity': identity}
    if busy:
        return {'status': 'busy', 'identity': identity}
    completed, mutation_res = run_on_main_thread_if_available(
        lambda: _execute_mutation(action, identity, order, request)
    )
    if not completed:
        status = 'scheduler-unavailable' if mutation_res == 'scheduler-unavailable' else 'busy'
        return {'status': status, 'identity': identity}
    return mutation_res


def location_main():
    root = __reader_root__
    pid = os.getpid()
    result = {'pid': pid, 'request': None, 'status': 'error'}
    try:
        with open(os.path.join(root, 'location-request-%d.json' % pid), 'r') as request_file:
            request = json.load(request_file)
        req_id = request.get('request')
        result['request'] = req_id
        result = run(request)
        result['pid'] = pid
        result['request'] = req_id
    except:  # noqa: E722
        exc_type, exc_val = sys.exc_info()[:2]
        if isinstance(exc_val, (KeyboardInterrupt, SystemExit)):
            raise
        cls = getattr(exc_val, '__class__', None) if exc_val is not None else None
        name = getattr(cls or exc_type, '__name__', 'Error')
        result['error'] = name + ': ' + repr(exc_val if exc_val is not None else exc_type)
    write_location_json(os.path.join(root, 'location-result-%d.json' % pid), pid, result)


location_main()
