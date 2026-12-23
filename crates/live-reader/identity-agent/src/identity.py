# -*- coding: utf-8 -*-
# 绑定专用只读探测：只输出角色身份与请求编号，不输出登录凭据和资产。
import sys
import json
import os


def _zaiji_run_identity():
    """在局部作用域执行只读角色身份探测并安全写出 JSON，结束后清理句柄引用。"""
    try:
        # 兼容游戏 Python 2 与测试 Python 3 的基础类型。
        text_types = (basestring,)
        integer_types = (int, long)
    except NameError:
        text_types = (str,)
        integer_types = (int,)

    # 请求文件由本客户端在每次探测前写入，避免复用上次读取结果。
    identity_root = __reader_root__
    identity_pid = os.getpid()
    identity_result = {'pid': identity_pid, 'ready': False, 'request': None}
    try:
        with open(identity_root + '/identity-request-%d.json' % identity_pid, 'r') as request_file:
            identity_result['request'] = json.load(request_file)['request']
        # 与完整读取器使用同一个已经实测的角色入口。
        globals_module = sys.modules.get('Globals')
        identity_player = (
            getattr(globals_module, 'player1', None) if globals_module is not None else None
        )
        if type(identity_player).__name__ == 'ClientAvatar':
            # 只有完整有效的角色身份才表示已登录到可读取的角色。
            identity_name = getattr(identity_player, 'name', None)
            identity_server = getattr(identity_player, 'server_id', None)
            identity_short = getattr(identity_player, 'short_id', None)
            # 合区前区服只用于展示，不替代合区后的稳定身份编号。
            identity_old_server = getattr(identity_player, 'old_server_id', None)
            if (
                not isinstance(identity_old_server, integer_types)
                or isinstance(identity_old_server, bool)
                or identity_old_server <= 0
            ):
                identity_old_server = None
            if (
                isinstance(identity_name, text_types)
                and identity_name.strip()
                and isinstance(identity_server, integer_types)
                and not isinstance(identity_server, bool)
                and identity_server > 0
                and isinstance(identity_short, integer_types)
                and not isinstance(identity_short, bool)
                and identity_short > 0
            ):
                identity_result['ready'] = True
                identity_result['role'] = {
                    'name': identity_name,
                    'server_id': identity_server,
                    'short_id': identity_short,
                    'old_server_id': identity_old_server,
                }
    except Exception as identity_error:
        identity_result['error'] = repr(identity_error)

    try:
        try:
            serialized = json.dumps(identity_result, ensure_ascii=True)
        except UnicodeDecodeError:
            serialized = json.dumps(identity_result, ensure_ascii=True, encoding='gbk')
    except Exception as enc_error:
        serialized = json.dumps(
            {
                'pid': identity_pid,
                'ready': False,
                'request': identity_result.get('request'),
                'error': repr(enc_error),
            },
            ensure_ascii=True,
        )
    # 启动器等待脚本结束后再读取文件；独立锁文件防止同一进程并发探测。
    with open(identity_root + '/identity-result-%d.json' % identity_pid, 'w') as result_file:
        result_file.write(serialized)


try:
    _zaiji_run_identity()
finally:
    del _zaiji_run_identity
