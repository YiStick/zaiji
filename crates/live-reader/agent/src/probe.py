# 在游戏内按全量或 8 域（scopes）只读采集角色快照并原子写入严格标准本地 JSON。
import datetime
import os
import sys


def _zaiji_run_probe():
    """在独立局部作用域执行快照采集，内存消毒序列化后原子落盘，零污染游戏状态。"""
    pid = os.getpid()
    result = {'ok': False, 'stage': 'locate_player', 'pid': pid}
    try:
        mod = sys.modules.get('Globals')
        player = getattr(mod, 'player1', None) if mod is not None else None
        if type(player).__name__ != 'ClientAvatar':
            result['error'] = 'Globals.player1 is not a ClientAvatar'
        else:
            result['candidate_count'] = 1
            result['player'] = entry(
                player, ('id', 'name', 'level', 'server_id', 'old_server_id', 'short_id')
            )
            result['captured_at'] = datetime.datetime.utcnow().strftime('%Y-%m-%dT%H:%M:%SZ')
            errors = {}
            injected = globals().get('__reader_scopes__')
            active_scopes = resolve_active_scopes(__reader_root__, pid, injected)
            if active_scopes is not None:
                result['scopes'] = sorted(active_scopes)

            def _want(scope_key):
                return active_scopes is None or scope_key in active_scopes

            if _want('profile'):
                read_profile_domain(player, result, errors)
            need_presets = _want('presets')
            need_souls = _want('souls')
            planned_souls = None
            if need_presets or need_souls:
                planned_souls = read_presets_domain(player, result, errors, need_presets)
            if _want('shikigami'):
                read_shikigami_domain(player, result, errors)
            if need_souls:
                read_souls_domain(player, result, errors, planned_souls)
            if _want('resources'):
                read_resources_domain(player, result, errors)
            if _want('realm'):
                read_realm_domain(player, result, errors)
            if _want('cosmetics'):
                read_cosmetics_domain(player, result, errors)
            if _want('activity'):
                read_activity_domain(result, errors)

            result['errors'] = errors
            result['ok'] = True
            result['stage'] = 'player_found'
    except Exception as e:
        result['error'] = repr(e)

    path = os.path.join(__reader_root__, 'result-%d.json' % pid)
    try:
        _zaiji_atomic_write_json(path, result)
    except Exception as enc_err:
        _zaiji_atomic_write_json(
            path,
            {'ok': False, 'stage': 'encode_error', 'pid': pid, 'error': repr(enc_err)},
        )
    return _zaiji_sanitize_json_tree(result)


try:
    _zaiji_last = _zaiji_run_probe()
    if globals().get('__name__') != '__main__':
        result = _zaiji_last
finally:
    del _zaiji_run_probe
    globals().pop('_zaiji_last', None)
