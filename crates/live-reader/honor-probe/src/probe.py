# -*- coding: utf-8 -*-
# 只读提取应援配置静态资源路径元数据（不触发包级 __getattr__ 或 cc.Image，顶层递归消毒 GBK/NaN 并原子写盘）。
import json
import os
import sys
import traceback

try:
    import thread as _honor_thread
except ImportError:
    import _thread as _honor_thread

try:
    _honor_str_types = (basestring,)
    _honor_int_types = (int, long)
except NameError:
    _honor_str_types = (str,)
    _honor_int_types = (int,)


def _decode_honor_text(val):
    if isinstance(val, bytes):
        for enc in ('utf-8', 'gbk'):
            try:
                return val.decode(enc)
            except Exception:
                pass
        return val.decode('utf-8', 'replace')
    return val


def _sanitize_honor_tree(obj, depth=0):
    if depth > 12 or obj is None or isinstance(obj, bool):
        return obj if depth <= 12 else None
    if isinstance(obj, _honor_int_types):
        return obj
    if isinstance(obj, float):
        return obj if (obj == obj and obj != float('inf') and obj != float('-inf')) else None
    if isinstance(obj, bytes):
        return _decode_honor_text(obj)
    if isinstance(obj, _honor_str_types):
        return obj
    if isinstance(obj, (list, tuple)):
        return [_sanitize_honor_tree(item, depth + 1) for item in list(obj)]
    if isinstance(obj, dict):
        return dict(
            (
                _decode_honor_text(k)
                if isinstance(k, bytes)
                else (k if isinstance(k, _honor_str_types) else str(k)),
                _sanitize_honor_tree(v, depth + 1),
            )
            for k, v in list(obj.items())
        )
    return _decode_honor_text(repr(obj))


def _atomic_write_honor_file(path, raw_bytes):
    tmp_path = '%s.%d.%d.tmp' % (path, os.getpid(), _honor_thread.get_ident())
    try:
        with open(tmp_path, 'wb') as f:
            f.write(raw_bytes)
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


reader_root = os.path.dirname(__probe_root__)
out = []

try:
    clubid = sys.modules.get('com.data.cdata.clubid')
    if clubid is None:
        cdata_pkg = sys.modules.get('com.data.cdata')
        pkg_dict = getattr(cdata_pkg, '__dict__', None) if cdata_pkg is not None else None
        clubid = pkg_dict.get('clubid') if isinstance(pkg_dict, dict) else None
    table = getattr(clubid, 'data', None) if clubid is not None else None
    if not isinstance(table, dict):
        raise RuntimeError('com.data.cdata.clubid is not loaded')

    for i, raw_cfg in list(table.items()):
        config = raw_cfg if isinstance(raw_cfg, dict) else {}
        icon = _decode_honor_text(config.get('icon'))
        name = _decode_honor_text(config.get('name'))
        item_id = _decode_honor_text(i)
        if not icon or not isinstance(icon, _honor_str_types):
            continue
        path = 'icon/yingyuan/%s.png' % icon
        out.append(
            {'id': item_id, 'name': name, 'source': path, 'saved': False, 'mode': 'metadata-only'}
        )
    payload = json.dumps(_sanitize_honor_tree(out), ensure_ascii=True, allow_nan=False).encode(
        'utf-8'
    )
    _atomic_write_honor_file(os.path.join(reader_root, 'support-images-v30.json'), payload)
except Exception:
    err_text = _decode_honor_text(traceback.format_exc())
    _atomic_write_honor_file(
        os.path.join(reader_root, 'support-error-v30.txt'),
        err_text.encode('utf-8'),
    )
