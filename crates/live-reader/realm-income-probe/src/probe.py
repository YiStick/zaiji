# 读取寄养已结算且未领取的累计奖励；内存严格 JSON 序列化（禁 NaN）后原子落盘。


def _zaiji_probe_realm_income():
    """无参数；读取单个已登录角色的累计奖励并向显式目录原子写入结果。"""
    import json
    import os
    import sys
    import time
    import traceback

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
        result['error'] = traceback.format_exc()

    path = os.path.join(
        __reader_root__, 'realm-income-%d-%d.json' % (os.getpid(), int(time.time() * 1000))
    )
    temporary = path + '.tmp'
    raw = json.dumps(result, ensure_ascii=True, allow_nan=False).encode('utf-8')
    with open(temporary, 'wb') as output:
        output.write(raw)
        output.flush()
    if hasattr(os, 'replace'):
        os.replace(temporary, path)
    else:
        if os.path.exists(path):
            os.remove(path)
        os.rename(temporary, path)


try:
    _zaiji_probe_realm_income()
finally:
    del _zaiji_probe_realm_income
    globals().pop('_zaiji_realm_snapshotter', None)
    globals().pop('_zaiji_realm_code_summary', None)
    globals().pop('_zaiji_read_foster_reward', None)
    globals().pop('_zaiji_sum_foster_rewards', None)
