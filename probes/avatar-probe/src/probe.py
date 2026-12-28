# -*- coding: utf-8 -*-
# 只读采样角色头像字段、轮换状态及公共配置结构（查 __dict__ 防惰性导入，顶层递归消毒 GBK/NaN 后保护写盘）。
import json
import os
import sys

try:
    import thread as _av_thread
except ImportError:
    import _thread as _av_thread

try:
    _av_str_types = (basestring,)
    _av_int_types = (int, long)
except NameError:
    _av_str_types = (str,)
    _av_int_types = (int,)


def _safe_key(val):
    """将任意键或字节串无损转为安全文本（兼容 UTF-8 / GBK）。"""
    if isinstance(val, bytes):
        for enc in ('utf-8', 'gbk'):
            try:
                return val.decode(enc)
            except Exception:
                pass
        return val.decode('utf-8', 'replace')
    return val if isinstance(val, _av_str_types) else str(val)


def _safe_repr(value, limit=400):
    try:
        text = repr(value)
    except Exception as error:
        text = '<repr error: %r>' % (error,)
    return _safe_key(text)[:limit]


def _sanitize_av(obj, depth=0):
    """递归消毒输出字典，转换非 UTF-8 字节串并剔除 NaN/Inf。"""
    if depth > 20 or obj is None or isinstance(obj, bool) or isinstance(obj, _av_int_types):
        return obj if depth <= 20 else None
    if isinstance(obj, float):
        return obj if (obj == obj and obj != float('inf') and obj != float('-inf')) else None
    if isinstance(obj, bytes) or isinstance(obj, _av_str_types):
        return _safe_key(obj)
    if isinstance(obj, (list, tuple)):
        return [_sanitize_av(v, depth + 1) for v in list(obj)]
    if isinstance(obj, dict):
        return dict((_safe_key(k), _sanitize_av(v, depth + 1)) for k, v in list(obj.items()))
    return _safe_repr(obj)


def _dump_mapping(mapping, max_items=12):
    if mapping is None or not hasattr(mapping, 'items'):
        return None
    return dict((_safe_key(k), _safe_repr(v)) for k, v in list(mapping.items())[:max_items])


def _dump_val(row, max_items=24):
    return _dump_mapping(row, max_items) if hasattr(row, 'items') else _safe_repr(row)


def _inspect_config(module_name, extra_keys):
    """只读检查已加载的头像配置表（直查包 __dict__ 防惰性导入副作用）。"""
    module = sys.modules.get(module_name)
    if module is None and module_name.startswith('com.data.cdata.'):
        pkg_dict = getattr(sys.modules.get('com.data.cdata'), '__dict__', None)
        module = (
            pkg_dict.get(module_name.rsplit('.', 1)[-1]) if isinstance(pkg_dict, dict) else None
        )
    if module is None:
        return {'loaded': False, 'error': 'module not loaded in sys.modules'}
    table = getattr(module, 'data', None)
    members = [_safe_key(n) for n in dir(module) if not _safe_key(n).startswith('_')][:40]
    info = {
        'loaded': True,
        'members': members,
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
        for key in list(table.keys())[:10] if hasattr(table, 'keys') else ():
            info['sample_rows'][_safe_key(key)] = _dump_val(table.get(key), 24)
    except Exception as error:
        info['sample_error'] = _safe_repr(error)
    for key in extra_keys:
        if key is not None:
            try:
                info['extra_rows'][_safe_key(key)] = _dump_val(table.get(key), 24)
            except Exception as error:
                info['extra_rows'][_safe_key(key)] = {'error': _safe_repr(error)}
    return info


pid = os.getpid()
out = {'ok': False, 'pid': pid}
try:
    player = getattr(sys.modules.get('Globals'), 'player1', None)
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
        attrs, extra_attrs, record_hits = {}, {}, {}
        for name in attr_names:
            try:
                val = getattr(player, name, None)
                attrs[name] = {'type': _safe_key(type(val).__name__), 'value': _dump_val(val, 20)}
            except Exception as error:
                attrs[name] = {'error': _safe_repr(error)}
        for name in dir(player):
            name_u = _safe_key(name)
            if (
                not name_u.startswith('_')
                and name_u not in attrs
                and any(t in name_u.lower() for t in ('head', 'avatar', 'turn'))
            ):
                try:
                    val = getattr(player, name)
                    if not callable(val):
                        extra_attrs[name_u] = {
                            'type': _safe_key(type(val).__name__),
                            'value': _safe_repr(val, 200),
                        }
                except Exception as error:
                    extra_attrs[name_u] = {'error': _safe_repr(error)}
        records = getattr(player, 'recordparam', None)
        for key, val in list(records.items()) if isinstance(records, dict) else ():
            key_u = _safe_key(key)
            if any(t in key_u.lower() for t in ('head', 'avatar', 'icon', 'turn')):
                record_hits[key_u] = {
                    'type': _safe_key(type(val).__name__),
                    'value': _safe_repr(val, 240),
                }
        head_icon = getattr(player, 'headIcon', None)
        icon_vals = list(head_icon.values()) if hasattr(head_icon, 'values') else ()
        lookup_keys = [getattr(player, 'headSkin', None)] + [
            v for v in icon_vals if isinstance(v, _av_int_types) and not isinstance(v, bool)
        ]
        out['player_avatar'] = {
            'attrs': attrs,
            'extra_attrs': extra_attrs,
            'recordparam_hits': record_hits,
        }
        out['configs'] = dict(
            (short, _inspect_config('com.data.cdata.' + short, lookup_keys))
            for short in ('head_skin', 'recommendhead', 'recommendhead_gc')
        )
        out['ok'] = True
except Exception as error:
    out['error'] = _safe_repr(error)

output_path = os.path.join(__probe_root__, 'avatar-probe-%d.json' % pid)
tmp_path = '%s.%d.%d.tmp' % (output_path, pid, _av_thread.get_ident())
try:
    raw_bytes = json.dumps(_sanitize_av(out), ensure_ascii=True, allow_nan=False, indent=2).encode(
        'utf-8'
    )
except Exception as enc_err:
    err_doc = {'ok': False, 'pid': pid, 'error': 'encode: ' + _safe_repr(enc_err)}
    raw_bytes = json.dumps(err_doc, ensure_ascii=True, allow_nan=False).encode('utf-8')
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
    if os.path.exists(tmp_path):
        try:
            os.remove(tmp_path)
        except Exception:
            pass
    raise
