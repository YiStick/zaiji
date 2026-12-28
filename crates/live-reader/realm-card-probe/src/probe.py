# -*- coding: utf-8 -*-
# 纯只读导出已核实编号的公共结界卡静态 cdata 配置与资源路径（严禁调用 ui.ItemIcon 或 cc.Image 等任何游戏方法）。
import io
import json
import os
import sys
import traceback

try:
    import thread as _rc_thread
except ImportError:
    import _thread as _rc_thread

try:
    _rc_text_types = (basestring,)
    _rc_int_types = (int, long)
except NameError:
    _rc_text_types = (str,)
    _rc_int_types = (int,)


def _to_unicode(val):
    if isinstance(val, bytes):
        for enc in ('utf-8', 'gbk'):
            try:
                return val.decode(enc)
            except Exception:
                pass
        return val.decode('utf-8', 'replace')
    return val


def _sanitize_rc(val, depth=0):
    if depth > 12 or val is None or isinstance(val, bool):
        return val if depth <= 12 else None
    if isinstance(val, _rc_int_types):
        return val
    if isinstance(val, float):
        return val if (val == val and val != float('inf') and val != float('-inf')) else None
    if isinstance(val, bytes):
        return _to_unicode(val)
    if isinstance(val, _rc_text_types):
        return val
    if isinstance(val, (list, tuple)):
        return [_sanitize_rc(item, depth + 1) for item in list(val)]
    if isinstance(val, dict):
        return dict(
            (
                _to_unicode(k)
                if isinstance(k, bytes)
                else (k if isinstance(k, _rc_text_types) else str(k)),
                _sanitize_rc(v, depth + 1),
            )
            for k, v in list(val.items())
        )
    return _to_unicode(repr(val))


def _lookup_cdata_table(short_name):
    mod = sys.modules.get('com.data.cdata.' + short_name)
    if mod is None:
        pkg = sys.modules.get('com.data.cdata')
        pkg_dict = getattr(pkg, '__dict__', None) if pkg is not None else None
        mod = pkg_dict.get(short_name) if isinstance(pkg_dict, dict) else None
    table = getattr(mod, 'data', None) if mod is not None else None
    return (mod, table) if isinstance(table, dict) else (mod, None)


def _atomic_write_utf8(path, text):
    data = _to_unicode(text).encode('utf-8')
    tmp_path = '%s.%d.%d.tmp' % (path, os.getpid(), _rc_thread.get_ident())
    try:
        with open(tmp_path, 'wb') as output:
            output.write(data)
            output.flush()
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


root = os.path.join(os.path.dirname(__probe_root__), 'realm-card-export-v1')
if not os.path.isdir(root):
    os.makedirs(root)

try:
    with io.open(os.path.join(root, 'request.json'), 'r', encoding='utf-8') as source:
        request = json.load(source)
    cards, cards_table = _lookup_cdata_table('JJCard')
    if cards is None or cards_table is None:
        raise RuntimeError('com.data.cdata.JJCard is not loaded')
    _item_mod, item_table = _lookup_cdata_table('item')
    card_pairs = list(cards_table.items())
    catalog_payload = _sanitize_rc(
        {
            'fields': [name for name in dir(cards) if not name.startswith('_')],
            'data': [
                {
                    'id': int(key),
                    'config': dict(list(cfg.items())) if isinstance(cfg, dict) else None,
                }
                for key, cfg in card_pairs
            ],
        }
    )
    _atomic_write_utf8(
        os.path.join(root, 'catalog-v3.json'),
        json.dumps(catalog_payload, ensure_ascii=True, allow_nan=False),
    )
    out = []
    for entry in list(request):
        item_id = int(entry['id'])
        expected_name = _to_unicode(entry['name'])
        row = {'id': item_id, 'name': expected_name, 'star': entry['star'], 'saved': False}
        try:
            raw_cfg = cards_table.get(item_id)
            config = raw_cfg if isinstance(raw_cfg, dict) else {}
            cfg_name = _to_unicode(config.get('name'))
            row['configuredName'] = cfg_name
            if cfg_name != expected_name or config.get('star') != entry['star']:
                raise ValueError('当前游戏定义与请求名称或星级不一致')
            raw_icon = config.get('icon')
            if not raw_icon and item_table is not None:
                item_cfg = item_table.get(item_id)
                if isinstance(item_cfg, dict):
                    raw_icon = item_cfg.get('icon')
            src_path = _to_unicode(raw_icon)
            if not isinstance(src_path, _rc_text_types) or not src_path:
                raise ValueError('游戏静态配置未提供图像路径')
            row['source'] = src_path
            row['mode'] = 'metadata-only'
        except Exception as error:
            row['error'] = _to_unicode(repr(error))
        out.append(row)
    mod_names = []
    for raw_name, mod_obj in list(sys.modules.items()):
        if mod_obj is None or not isinstance(raw_name, _rc_text_types + (bytes,)):
            continue
        name_u = _to_unicode(raw_name)
        low_u = name_u.lower()
        if name_u.startswith('com.data.cdata.') and ('jiejie' in low_u or 'card' in low_u):
            mod_names.append(name_u)
    result = _sanitize_rc({'icons': out, 'modules': sorted(mod_names)})
    _atomic_write_utf8(
        os.path.join(root, 'result-v4.json'),
        json.dumps(result, ensure_ascii=True, allow_nan=False),
    )
except Exception:
    _atomic_write_utf8(os.path.join(root, 'error.txt'), _to_unicode(traceback.format_exc()))
