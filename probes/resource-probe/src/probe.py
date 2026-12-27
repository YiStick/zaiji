# 导出游戏已加载的契灵公共配置；判空缓存模块、使用字典浅快照并原子写入本地 JSON。
import json
import os
import sys

try:
    _res_str_types = (basestring,)
except NameError:
    _res_str_types = (str,)


def _safe_res_key(val):
    if isinstance(val, bytes):
        for enc in ('utf-8', 'gbk'):
            try:
                return val.decode(enc)
            except Exception:
                pass
        return val.decode('utf-8', 'replace')
    if isinstance(val, _res_str_types):
        return val
    return str(val)


out = {}
for module_name in ('com.data.cdata.hunling_base', 'com.data.cdata.hunling_mark'):
    try:
        module = sys.modules.get(module_name)
        if module is None:
            raise KeyError(module_name)
        identifiers = range(100, 108) if 'base' in module_name else range(1, 11)
        out[module_name] = {
            'members': [name for name in dir(module) if not name.startswith('_')],
            'rows': {},
        }
        for identifier in identifiers:
            value = module.data.get(identifier)
            out[module_name]['rows'][str(identifier)] = (
                {
                    _safe_res_key(key): _safe_res_key(repr(field))[:600]
                    for key, field in list(value.items())
                }
                if (value and hasattr(value, 'items'))
                else None
            )
    except Exception as error:
        out[module_name] = {'error': _safe_res_key(repr(error))}

output_path = os.path.join(__probe_root__, 'hunling-config-%d.json' % os.getpid())
tmp_path = '%s.%d.tmp' % (output_path, os.getpid())
raw_bytes = json.dumps(out, ensure_ascii=True, allow_nan=False).encode('utf-8')
try:
    with open(tmp_path, 'wb') as output:
        output.write(raw_bytes)
        output.flush()
    if hasattr(os, 'replace'):
        os.replace(tmp_path, output_path)
    else:
        if os.path.exists(output_path):
            os.remove(output_path)
        os.rename(tmp_path, output_path)
except Exception:
    try:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
    except Exception:
        pass
    raise
