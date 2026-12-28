# -*- coding: utf-8 -*-
# 纯只读检查指定技能在静态 cdata.skill.data 中的展示字段及素材路径（零游戏方法调用，兼容 Py2 GBK 原子落盘）。
import json
import os
import sys

try:
    import thread as _sk_thread
except ImportError:
    import _thread as _sk_thread

try:
    _sk_text_types = (basestring,)
    _sk_int_types = (int, long)
except NameError:
    _sk_text_types = (str,)
    _sk_int_types = (int,)


def _sk_text(val):
    if isinstance(val, bytes):
        for enc in ('utf-8', 'gbk'):
            try:
                return val.decode(enc)
            except Exception:
                pass
        return val.decode('utf-8', 'replace')
    if isinstance(val, _sk_text_types):
        return val
    return repr(val)


def _sk_sanitize(obj, depth=0):
    if depth > 16 or obj is None or isinstance(obj, bool):
        return obj if depth <= 16 else None
    if isinstance(obj, _sk_int_types):
        return obj
    if isinstance(obj, float):
        return obj if (obj == obj and obj != float('inf') and obj != float('-inf')) else None
    if isinstance(obj, bytes) or isinstance(obj, _sk_text_types):
        return _sk_text(obj)
    if isinstance(obj, (list, tuple)):
        return [_sk_sanitize(v, depth + 1) for v in list(obj)]
    if isinstance(obj, dict):
        return dict((_sk_text(k), _sk_sanitize(v, depth + 1)) for k, v in list(obj.items()))
    return _sk_text(repr(obj))


skills = sys.modules.get('com.data.cdata.skill')
if skills is None:
    cdata_pkg = sys.modules.get('com.data.cdata')
    pkg_dict = getattr(cdata_pkg, '__dict__', None) if cdata_pkg is not None else None
    skills = pkg_dict.get('skill') if isinstance(pkg_dict, dict) else None

out = {}
for skill_id in (2731, 2732, 2733, 1003, 6111, 6112, 5931):
    try:
        skill_table = getattr(skills, 'data', None) if skills is not None else None
        if not isinstance(skill_table, dict):
            raise RuntimeError('com.data.cdata.skill.data is not loaded')
        raw_entry = skill_table.get(skill_id)
        if raw_entry is None:
            raw_entry = skill_table.get((skill_id, 1))
        value = (
            raw_entry.get(1)
            if (isinstance(raw_entry, dict) and isinstance(raw_entry.get(1), dict))
            else raw_entry
        )
        if isinstance(value, dict):
            filtered = {}
            for key, field_val in list(value.items()):
                key_u = _sk_text(key)
                if any(
                    term in key_u.lower() for term in ('icon', 'pic', 'skill_name', 'desc', 'image')
                ):
                    filtered[key_u] = _sk_text(field_val)[:300]
            out[str(skill_id)] = filtered
        else:
            out[str(skill_id)] = None
    except Exception as error:
        err_msg = error.args[0] if getattr(error, 'args', ()) else repr(error)
        out[str(skill_id)] = {'error': _sk_text(err_msg)}

out['cwd'] = _sk_text(os.getcwd())
out['executable'] = _sk_text(sys.executable)
target_path = os.path.join(os.path.dirname(__probe_root__), 'skill-icon-probe.json')
tmp_path = '%s.%d.%d.tmp' % (target_path, os.getpid(), _sk_thread.get_ident())
try:
    raw = json.dumps(_sk_sanitize(out), ensure_ascii=True, allow_nan=False).encode('utf-8')
except Exception as enc_err:
    raw = json.dumps(
        {'error': 'encode: ' + _sk_text(repr(enc_err))}, ensure_ascii=True, allow_nan=False
    ).encode('utf-8')
try:
    with open(tmp_path, 'wb') as output:
        output.write(raw)
        output.flush()
    if hasattr(os, 'replace'):
        os.replace(tmp_path, target_path)
    else:
        if os.path.exists(target_path):
            os.remove(target_path)
        os.rename(tmp_path, target_path)
except Exception:
    try:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
    except Exception:
        pass
    raise
