# -*- coding: utf-8 -*-
# 检查指定技能的真实展示字段及素材路径；兼容 Py2 unicode/GBK 文本并原子落盘。
import json
import os
import sys

try:
    _sk_text_types = (basestring,)
except NameError:
    _sk_text_types = (str,)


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


skills = sys.modules.get('com.data.cdata.skill')
out = {}
for skill_id in (2731, 2732, 2733, 1003, 6111, 6112, 5931):
    try:
        if skills is None:
            raise RuntimeError('com.data.cdata.skill is not loaded')
        value = skills.getSkillData(skill_id, 1, False)
        if value and hasattr(value, 'items'):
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
tmp_path = '%s.%d.tmp' % (target_path, os.getpid())
raw = json.dumps(out, ensure_ascii=True, allow_nan=False).encode('utf-8')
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
