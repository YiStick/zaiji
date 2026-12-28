# -*- coding: utf-8 -*-
# 绑定专用只读探测：只输出角色身份与请求编号（逐串 UTF-8/GBK 解码 + 内存序列化原子写盘）。
import json
import os
import sys

try:
    import thread as _id_thread
except ImportError:
    import _thread as _id_thread


def _decode_identity_text(val):
    if isinstance(val, bytes):
        for enc in ('utf-8', 'gbk'):
            try:
                return val.decode(enc)
            except Exception:
                pass
        return val.decode('utf-8', 'replace')
    return val


def _atomic_write_identity_json(path, payload):
    raw = json.dumps(payload, ensure_ascii=True, allow_nan=False).encode('utf-8')
    tid = _id_thread.get_ident()
    tmp_path = '%s.%d.%d.tmp' % (path, os.getpid(), tid)
    try:
        with open(tmp_path, 'wb') as f:
            f.write(raw)
            f.flush()
        if hasattr(os, 'replace'):
            os.replace(tmp_path, path)
        else:
            if os.path.exists(path):
                os.remove(path)
            os.rename(tmp_path, path)
    except Exception:
        try:
            if os.path.exists(tmp_path):
                os.remove(tmp_path)
        except Exception:
            pass
        raise


def _zaiji_run_identity():
    """在局部作用域执行只读角色身份探测并原子写出标准 JSON。"""
    try:
        text_types = (basestring,)
        integer_types = (int, long)
    except NameError:
        text_types = (str,)
        integer_types = (int,)

    identity_root = __reader_root__
    identity_pid = os.getpid()
    identity_result = {'pid': identity_pid, 'ready': False, 'request': None}
    try:
        req_path = os.path.join(identity_root, 'identity-request-%d.json' % identity_pid)
        with open(req_path, 'r') as request_file:
            raw_req = json.load(request_file).get('request')
            identity_result['request'] = (
                _decode_identity_text(raw_req)
                if isinstance(raw_req, text_types + (bytes,))
                else None
            )
        globals_module = sys.modules.get('Globals')
        identity_player = (
            getattr(globals_module, 'player1', None) if globals_module is not None else None
        )
        if type(identity_player).__name__ == 'ClientAvatar':
            raw_name = getattr(identity_player, 'name', None)
            identity_name = (
                _decode_identity_text(raw_name)
                if isinstance(raw_name, text_types + (bytes,))
                else None
            )
            identity_server = getattr(identity_player, 'server_id', None)
            identity_short = getattr(identity_player, 'short_id', None)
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
                    'server_id': int(identity_server),
                    'short_id': int(identity_short),
                    'old_server_id': (
                        int(identity_old_server) if identity_old_server is not None else None
                    ),
                }
    except Exception as identity_error:
        identity_result['error'] = repr(identity_error)

    out_path = os.path.join(identity_root, 'identity-result-%d.json' % identity_pid)
    try:
        _atomic_write_identity_json(out_path, identity_result)
    except Exception as enc_error:
        _atomic_write_identity_json(
            out_path,
            {
                'pid': identity_pid,
                'ready': False,
                'request': identity_result.get('request'),
                'error': repr(enc_error),
            },
        )


try:
    _zaiji_run_identity()
finally:
    del _zaiji_run_identity
