# -*- coding: utf-8 -*-
# 虚拟定位：读写游戏进程内定位缓存，并在写入/还原校验通过后调用 sync_self_pos 同步服务端。
# 兼容游戏 Python 2 与离线测试 Python 3；动作为 probe、apply、restore、status。
# 依赖前置片段 location_values.py（由 lib.rs 的 concat! 先于本文件执行）和宿主全局 __reader_root__。
# 输入：<root>/location-request-<pid>.json；输出：<root>/location-result-<pid>.json，
# 结果带 pid、request 与 status，状态含义见 docs/虚拟定位说明.md。
import sys
import json
import os

# 目标属性：(属性名, 模块名, 模块内类名)；属性可挂在模块上，也可挂在同名类上。
LOCATION_TARGETS = (
    ('win32_pos', 'module.jiejie.MapManager', 'MapManager'),
    ('login_lbs_king_location', 'module.lbs_king.LbsKingLogic', 'LbsKingLogic'),
    ('jj_self_pos', 'com.JiejieData', 'JiejieData'),
)
# 游戏自己拉取定位的状态位，都在 MapManager 上：(模块名, 类名)。
MAP_MODULE = ('module.jiejie.MapManager', 'MapManager')
# 定时器编号：0 表示没有进行中的定位请求。
TIMER_ATTRIBUTE = 'getRealLocation_timer'
# 定位回调：None 表示没有等待中的回调。
CALLBACK_ATTRIBUTE = 'getRealLocation_callback'


def find_holder(module_name, class_name, attribute):
    # module_name：游戏模块名；class_name：模块内同名类；attribute：要读写的属性名。
    # 返回真正持有该属性的模块或类，找不到返回 None。
    # 只使用游戏已加载的模块，不主动导入，避免触发游戏初始化代码。
    module = sys.modules.get(module_name)
    if module is None:
        return None
    for candidate in (module, getattr(module, class_name, None)):
        if candidate is not None and hasattr(candidate, attribute):
            return candidate
    return None


def locate():
    # 返回 (属性名 -> 持有者, 缺失项名称列表)；缺失时调用方必须拒绝操作。
    found = {}
    missing = []
    for attribute, module_name, class_name in LOCATION_TARGETS:
        holder = find_holder(module_name, class_name, attribute)
        if holder is None:
            missing.append(module_name + '.' + attribute)
        else:
            found[attribute] = holder
    for attribute in (TIMER_ATTRIBUTE, CALLBACK_ATTRIBUTE):
        holder = find_holder(MAP_MODULE[0], MAP_MODULE[1], attribute)
        if holder is None:
            missing.append(MAP_MODULE[0] + '.' + attribute)
        else:
            found[attribute] = holder
    return found, missing


def snapshot(found):
    # found：locate 返回的持有者表。返回 (属性名 -> 坐标记录或 None, 属性名 -> 格式错误原因)。
    # 格式不支持时记录原因，由调用方决定是否允许写入。
    values = {}
    errors = {}
    for attribute, _module, _class in LOCATION_TARGETS:
        if attribute not in found:
            continue
        try:
            values[attribute] = read_pair(getattr(found[attribute], attribute))
        except ValueError as error:
            errors[attribute] = str(error)
    return values, errors


def read_identity():
    # 角色标识 [角色编号, 区服编号] 用于发现窗口内切换角色；读取失败时视为游戏尚未就绪。
    # 优先用身份读取器已验证的 short_id，其次 id；只接受整数，方法或其他对象一律忽略，
    # 避免把无法写入 JSON 的游戏对象带进结果。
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


def write_values(found, wanted):
    # found：持有者表；wanted：属性名 -> 要写入的坐标记录（None 表示清空）。
    # 逐项写入后立刻回读校验；任何失败都整组回滚到写入前的值，返回失败项，空列表表示成功。
    before, _errors = snapshot(found)
    failed = []
    for attribute, pair in wanted.items():
        try:
            setattr(found[attribute], attribute, to_game_value(pair))
        except Exception as error:
            failed.append(attribute + ': ' + repr(error))
    after, _errors = snapshot(found)
    failed += [name for name, pair in wanted.items() if not same_pair(after.get(name), pair)]
    if failed:
        for attribute, pair in before.items():
            try:
                setattr(found[attribute], attribute, to_game_value(pair))
            except Exception as error:
                # 回滚也失败时必须报告，调用方不能误以为已恢复原值。
                failed.append('rollback ' + attribute + ': ' + repr(error))
    return failed


def run(request):
    # request：启动器写入的请求对象。返回带 status 的结果字典，业务失败不抛异常。
    action = request.get('action')
    if action not in ('probe', 'apply', 'restore', 'status'):
        return {'status': 'bad-request'}
    found, missing = locate()
    if missing:
        return {'status': 'unsupported', 'missing': missing}
    identity = read_identity()
    if identity is None:
        return {'status': 'not-ready'}
    # expected 为首次写入时记录的角色标识；与当前不同说明窗口内切换过角色。
    expected = request.get('identity')
    if action in ('apply', 'restore', 'status') and expected is not None and expected != identity:
        return {'status': 'character-changed', 'identity': identity}
    current, errors = snapshot(found)
    # busy 表示游戏正在自己拉取定位，此时不插手。
    busy = not (
        getattr(found[TIMER_ATTRIBUTE], TIMER_ATTRIBUTE) == 0
        and getattr(found[CALLBACK_ATTRIBUTE], CALLBACK_ATTRIBUTE) is None
    )
    result = {'status': 'ok', 'identity': identity, 'current': current, 'errors': errors}
    # restorable：游戏进程内是否保存着首次应用前的原值，决定能否还原。
    result['restorable'] = get_original() is not None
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
    target = None
    if action == 'apply':
        target = valid_coordinate(request)
        if target is None:
            return {'status': 'bad-request'}
        wanted = dict(
            (name, build_pair(current[name], target[0], target[1], order)) for name in current
        )
    else:
        # 还原优先用游戏进程内可信原值；仅当退回到外部请求提供的回退记录时校验地理坐标边界。
        in_process_original = get_original()
        wanted = in_process_original if in_process_original is not None else request.get('original')
        if wanted is None:
            return {'status': 'no-record', 'identity': identity}
        if not isinstance(wanted, dict) or set(wanted) != set(current):
            return {'status': 'bad-request'}
        if in_process_original is None and not all(
            valid_restore_pair(pair) for pair in wanted.values()
        ):
            return {'status': 'bad-request'}
    failed = write_values(found, wanted)
    if failed:
        return {'status': 'verify-failed', 'failed': failed, 'identity': identity}
    if action == 'apply':
        # 首次应用前的值保存在游戏进程内；再次应用不会覆盖它。
        result['original'] = keep_original(current)
    else:
        clear_original()
    result['restorable'] = get_original() is not None
    result['current'], _errors = snapshot(found)
    synced, sync_error = sync_server(action, result['current'], target)
    result['synced'] = synced
    if sync_error:
        result['sync_error'] = sync_error
    return result


def write_result(root, pid, result):
    # 结果写入失败时再退一步写最小结果，保证调用方总能拿到带 pid 和请求编号的状态。
    path = root + '/location-result-%d.json' % pid
    try:
        text = json.dumps(result, ensure_ascii=True, default=repr)
    except Exception as error:
        text = json.dumps(
            {
                'pid': pid,
                'request': result.get('request'),
                'status': 'error',
                'error': 'result-encode: ' + repr(error),
            }
        )
    with open(path, 'w') as result_file:
        result_file.write(text)


def location_main():
    # root：客户端传入的结果目录；pid：游戏进程编号，用于隔离多开窗口的文件。
    root = __reader_root__
    pid = os.getpid()
    # result 默认为脚本级失败；request 回填后调用方才会接受结果。任何异常都转成 error 状态，
    # 并带上异常类型和说明（ASCII），避免只剩宿主的执行失败码。
    result = {'pid': pid, 'request': None, 'status': 'error'}
    try:
        with open(root + '/location-request-%d.json' % pid, 'r') as request_file:
            request = json.load(request_file)
        # 先回填请求编号：之后即使抛出异常，调用方也能核对归属并看到真实原因。
        result['request'] = request.get('request')
        result = run(request)
        result['pid'] = pid
        result['request'] = request.get('request')
    except Exception as error:
        result['error'] = type(error).__name__ + ': ' + repr(error)
    write_result(root, pid, result)


# 结果文件无法写入时让异常自然传播给宿主，避免静默吞错导致宿主返回码 0。
location_main()
