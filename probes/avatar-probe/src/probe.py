# 只读采样角色头像字段、轮换状态及 recommendhead/head_skin 公共配置结构（实时字典快照 + 原子写盘）。
import json
import os
import sys

try:
    _av_str_types = (basestring,)
except NameError:
    _av_str_types = (str,)


def _safe_key(val):
    if isinstance(val, bytes):
        for enc in ('utf-8', 'gbk'):
            try:
                return val.decode(enc)
            except Exception:
                pass
        return val.decode('utf-8', 'replace')
    if isinstance(val, _av_str_types):
        return val
    return str(val)


def _safe_repr(value, limit=400):
    try:
        text = repr(value)
    except Exception as error:
        text = '<repr error: %r>' % (error,)
    return _safe_key(text)[:limit]


def _dump_mapping(mapping, max_items=12):
    if mapping is None or not hasattr(mapping, 'items'):
        return None
    rows = {}
    for key, value in list(mapping.items())[:max_items]:
        rows[_safe_key(key)] = _safe_repr(value)
    return rows


def _inspect_config(module_name, extra_keys):
    module = sys.modules.get(module_name)
    if module is None and module_name.startswith('com.data.cdata.'):
        cdata_pkg = sys.modules.get('com.data.cdata')
        short_name = module_name.rsplit('.', 1)[-1]
        module = getattr(cdata_pkg, short_name, None) if cdata_pkg is not None else None
    if module is None:
        return {'loaded': False, 'error': 'module not loaded in sys.modules'}
    table = getattr(module, 'data', None)
    info = {
        'loaded': True,
        'members': [name for name in dir(module) if not name.startswith('_')][:40],
        'has_data': table is not None,
        'sample_rows': {},
        'extra_rows': {},
    }
    if table is None:
        return info
    try:
        info['total_count'] = len(table)
    except Exception:
        info['total_count'] = None
    try:
        keys = list(table.keys())[:10] if hasattr(table, 'keys') else []
        for key in keys:
            row = table.get(key)
            info['sample_rows'][_safe_key(key)] = (
                _dump_mapping(row, 24) if hasattr(row, 'items') else _safe_repr(row)
            )
    except Exception as error:
        info['sample_error'] = _safe_repr(error)
    for key in extra_keys:
        if key is None:
            continue
        try:
            row = table.get(key)
            info['extra_rows'][_safe_key(key)] = (
                _dump_mapping(row, 24) if hasattr(row, 'items') else _safe_repr(row)
            )
        except Exception as error:
            info['extra_rows'][_safe_key(key)] = {'error': _safe_repr(error)}
    return info


out = {'ok': False, 'pid': os.getpid()}
try:
    globals_module = sys.modules.get('Globals')
    player = getattr(globals_module, 'player1', None) if globals_module is not None else None
    if type(player).__name__ != 'ClientAvatar':
        out['error'] = 'Globals.player1 is not a ClientAvatar'
    else:
        attr_names = (
            'headIcon',
            'head_t',
            'headSkin',
            'bubble_head_id',
            'space_head_id',
            'team_bg_head_id',
        )
        attrs = {}
        for name in attr_names:
            try:
                value = getattr(player, name, None)
                attrs[name] = {
                    'type': type(value).__name__,
                    'value': _dump_mapping(value, 20)
                    if hasattr(value, 'items')
                    else _safe_repr(value),
                }
            except Exception as error:
                attrs[name] = {'error': _safe_repr(error)}
        extra_attrs = {}
        for name in dir(player):
            lower = name.lower()
            if name.startswith('_') or name in attrs:
                continue
            if not any(token in lower for token in ('head', 'avatar', 'turn')):
                continue
            try:
                value = getattr(player, name)
                if callable(value):
                    continue
                extra_attrs[name] = {'type': type(value).__name__, 'value': _safe_repr(value, 200)}
            except Exception as error:
                extra_attrs[name] = {'error': _safe_repr(error)}
        record_hits = {}
        records = getattr(player, 'recordparam', None)
        if isinstance(records, dict):
            for key, value in list(records.items()):
                key_u = _safe_key(key)
                if any(token in key_u.lower() for token in ('head', 'avatar', 'icon', 'turn')):
                    record_hits[key_u] = {
                        'type': type(value).__name__,
                        'value': _safe_repr(value, 240),
                    }
        lookup_keys = [getattr(player, 'headSkin', None)]
        head_icon = getattr(player, 'headIcon', None)
        if hasattr(head_icon, 'values'):
            for item in list(head_icon.values()):
                if isinstance(item, int) and not isinstance(item, bool):
                    lookup_keys.append(item)
        out['player_avatar'] = {
            'attrs': attrs,
            'extra_attrs': extra_attrs,
            'recordparam_hits': record_hits,
        }
        out['configs'] = {
            'head_skin': _inspect_config('com.data.cdata.head_skin', lookup_keys),
            'recommendhead': _inspect_config('com.data.cdata.recommendhead', lookup_keys),
            'recommendhead_gc': _inspect_config('com.data.cdata.recommendhead_gc', lookup_keys),
        }
        out['ok'] = True
except Exception as error:
    out['error'] = _safe_repr(error)

output_path = os.path.join(__probe_root__, 'avatar-probe-%d.json' % os.getpid())
tmp_path = '%s.%d.tmp' % (output_path, os.getpid())
raw_bytes = json.dumps(out, ensure_ascii=True, allow_nan=False, indent=2).encode('utf-8')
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
