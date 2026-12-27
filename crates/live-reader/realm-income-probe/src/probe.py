# 读取寄养已结算且未领取的累计奖励；递归消毒 UTF-8/GBK 字节串后原子落盘并在异常时清理临时文件。


def _zaiji_probe_realm_income():
    """无参数；读取单个已登录角色的累计奖励并向显式目录原子写入结果。"""
    import json
    import os
    import sys
    import time
    import traceback

    try:
        str_types = (basestring,)
        int_types = (int, long)
    except NameError:
        str_types = (str,)
        int_types = (int,)

    def _dec(val):
        if isinstance(val, bytes):
            for enc in ('utf-8', 'gbk'):
                try:
                    return val.decode(enc)
                except Exception:
                    pass
            return val.decode('utf-8', 'replace')
        return val

    def _clean(obj, depth=0):
        if depth > 20 or obj is None or isinstance(obj, bool):
            return obj if depth <= 20 else None
        if isinstance(obj, int_types):
            return obj
        if isinstance(obj, float):
            return obj if (obj == obj and obj != float('inf') and obj != float('-inf')) else None
        if isinstance(obj, bytes):
            return _dec(obj)
        if isinstance(obj, str_types):
            return obj
        if isinstance(obj, (list, tuple)):
            return [_clean(v, depth + 1) for v in list(obj)]
        if isinstance(obj, dict):
            return dict(
                (
                    _dec(k)
                    if isinstance(k, bytes)
                    else (k if isinstance(k, str_types) else str(k)),
                    _clean(v, depth + 1),
                )
                for k, v in list(obj.items())
            )
        return _dec(repr(obj))

    result = {
        'pid': os.getpid(),
        'captured_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
        'probe_version': 5,
        'ok': False,
        'unclaimed_foster_reward': None,
    }
    try:
        mod = sys.modules.get('Globals')
        player = getattr(mod, 'player1', None) if mod is not None else None
        if type(player).__name__ != 'ClientAvatar':
            raise ValueError('Globals.player1 is not a ClientAvatar')
        snapshot = _zaiji_realm_snapshotter()
        result['unclaimed_foster_reward'] = _zaiji_read_foster_reward(player, snapshot)
        sources = {}
        for module_name, class_name, method_name in (
            ('scenemembers.JiejieManageScene', 'JiejieManageScene', 'updateHeroHarvestIcon'),
            (
                'module.jiejie.JiejieManageScenePanel',
                'JiejieManageScenePanel',
                'onFriendHarvestClk',
            ),
        ):
            mod_ref = sys.modules.get(module_name)
            model = getattr(mod_ref, class_name, None) if mod_ref is not None else None
            method = getattr(model, method_name, None)
            sources[module_name + '.' + method_name] = _zaiji_realm_code_summary(method)
        result['source_code'] = sources
        result['ok'] = True
    except Exception:
        result['error'] = _dec(traceback.format_exc())

    path = os.path.join(
        __reader_root__, 'realm-income-%d-%d.json' % (os.getpid(), int(time.time() * 1000))
    )
    temporary = path + '.tmp'
    raw = json.dumps(_clean(result), ensure_ascii=True, allow_nan=False).encode('utf-8')
    try:
        with open(temporary, 'wb') as output:
            output.write(raw)
            output.flush()
        if hasattr(os, 'replace'):
            os.replace(temporary, path)
        else:
            if os.path.exists(path):
                os.remove(path)
            os.rename(temporary, path)
    except Exception:
        try:
            if os.path.exists(temporary):
                os.remove(temporary)
        except Exception:
            pass
        raise


try:
    _zaiji_probe_realm_income()
finally:
    del _zaiji_probe_realm_income
    globals().pop('_zaiji_realm_snapshotter', None)
    globals().pop('_zaiji_realm_code_summary', None)
    globals().pop('_zaiji_read_foster_reward', None)
    globals().pop('_zaiji_sum_foster_rewards', None)
