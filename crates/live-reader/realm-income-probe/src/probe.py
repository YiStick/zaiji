# 读取寄养已结算且未领取的累计奖励；依赖 lib.rs 中四个前置分片及 __reader_root__。
# 不调用领取、刷新或寄养方法，也不导出余额、登录信息及完整玩家对象。


def _zaiji_probe_realm_income():
    """无参数；读取单个已登录角色的累计奖励并向显式目录原子写入结果。"""
    import json
    import os
    import sys
    import time
    import traceback

    # result 绑定实际进程与采样时间；只有完整校验并汇总成功才将 ok 置为 True。
    result = {
        'pid': os.getpid(),
        'captured_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
        'probe_version': 5,
        'ok': False,
        'unclaimed_foster_reward': None,
    }
    try:
        # player 使用正式读取器的同一定位入口；snapshot 只负责小范围原值预览。
        player = getattr(sys.modules.get('Globals'), 'player1', None)
        if type(player).__name__ != 'ClientAvatar':
            raise ValueError('Globals.player1 is not a ClientAvatar')
        snapshot = _zaiji_realm_snapshotter()
        result['unclaimed_foster_reward'] = _zaiji_read_foster_reward(player, snapshot)
        # sources 记录领取图标和点击入口的静态引用，以核对参数的实际业务用途。
        sources = {}
        for module_name, class_name, method_name in (
            ('scenemembers.JiejieManageScene', 'JiejieManageScene', 'updateHeroHarvestIcon'),
            (
                'module.jiejie.JiejieManageScenePanel',
                'JiejieManageScenePanel',
                'onFriendHarvestClk',
            ),
        ):
            # model、method 仅取已加载的类与方法，不创建界面或执行点击事件。
            model = getattr(sys.modules.get(module_name), class_name, None)
            method = getattr(model, method_name, None)
            sources[module_name + '.' + method_name] = _zaiji_realm_code_summary(method)
        result['source_code'] = sources
        result['ok'] = True
    except Exception:
        result['error'] = traceback.format_exc()

    # path、temporary 为独立输出与中间文件，毫秒时间避免覆盖历史探测证据。
    path = os.path.join(
        __reader_root__, 'realm-income-%d-%d.json' % (os.getpid(), int(time.time() * 1000))
    )
    temporary = path + '.tmp'
    with open(temporary, 'w') as output:
        json.dump(result, output, ensure_ascii=True)
    os.rename(temporary, path)


try:
    _zaiji_probe_realm_income()
finally:
    del _zaiji_probe_realm_income
    globals().pop('_zaiji_realm_snapshotter', None)
    globals().pop('_zaiji_realm_code_summary', None)
    globals().pop('_zaiji_read_foster_reward', None)
    globals().pop('_zaiji_sum_foster_rewards', None)
