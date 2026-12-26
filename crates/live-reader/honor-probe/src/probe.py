# -*- coding: utf-8 -*-
# 只读提取应援配置静态资源路径元数据（严禁在远程线程调用非线程安全的 cc.Image）。
import json
import os
import traceback


def _decode_honor_text(val):
    if isinstance(val, bytes):
        for enc in ('utf-8', 'gbk'):
            try:
                return val.decode(enc)
            except Exception:
                pass
        return val.decode('utf-8', 'replace')
    return val


def _atomic_write_honor_file(path, raw_bytes):
    tmp_path = '%s.%d.tmp' % (path, os.getpid())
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
    from com.data.cdata import clubid

    for i, raw_cfg in list(clubid.data.items()):
        config = raw_cfg if isinstance(raw_cfg, dict) else {}
        icon = _decode_honor_text(config.get('icon'))
        name = _decode_honor_text(config.get('name'))
        if not icon:
            continue
        path = 'icon/yingyuan/%s.png' % icon
        out.append({'id': i, 'name': name, 'source': path, 'saved': False, 'mode': 'metadata-only'})
    payload = json.dumps(out, ensure_ascii=True, allow_nan=False).encode('utf-8')
    _atomic_write_honor_file(os.path.join(reader_root, 'support-images-v30.json'), payload)
except Exception:
    _atomic_write_honor_file(
        os.path.join(reader_root, 'support-error-v30.txt'),
        traceback.format_exc().encode('utf-8'),
    )
