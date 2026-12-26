# 只读导出已核实编号的公共结界卡配置与包内静态资源路径（严禁异线程调用 cc.Image，交由离线提取器解包）。
import io
import json
import os
import sys
import traceback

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


def _atomic_write_utf8(path, text):
    data = text.encode('utf-8') if not isinstance(text, bytes) else text
    tmp_path = '%s.%d.tmp' % (path, os.getpid())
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
    icons = sys.modules.get('ui.ItemIcon')
    cards = sys.modules.get('com.data.cdata.JJCard')
    if cards is None:
        raise RuntimeError('com.data.cdata.JJCard is not loaded')
    card_pairs = list(cards.data.items())
    catalog_payload = _sanitize_rc(
        {
            'fields': [name for name in dir(cards) if not name.startswith('_')],
            'data': [
                {
                    'id': int(key),
                    'config': dict(list(cfg.items())) if hasattr(cfg, 'items') else None,
                }
                for key, cfg in card_pairs
            ],
        }
    )
    _atomic_write_utf8(
        os.path.join(root, 'catalog-v3.json'),
        json.dumps(catalog_payload, ensure_ascii=False, allow_nan=False),
    )
    out = []
    for entry in list(request):
        item_id = int(entry['id'])
        expected_name = _to_unicode(entry['name'])
        row = {'id': item_id, 'name': expected_name, 'star': entry['star'], 'saved': False}
        try:
            config = cards.data.get(item_id) or {}
            cfg_name = _to_unicode(config.get('name'))
            row['configuredName'] = cfg_name
            if cfg_name != expected_name or config.get('star') != entry['star']:
                raise ValueError('当前游戏定义与请求名称或星级不一致')
            getter = getattr(icons, 'getItemIconPathByItemId', None) if icons is not None else None
            src_path = (
                _to_unicode(getter(item_id))
                if callable(getter)
                else _to_unicode(config.get('icon'))
            )
            if not isinstance(src_path, _rc_text_types) or not src_path:
                raise ValueError('游戏未返回明确的静态图像路径')
            row['source'] = src_path
            row['mode'] = 'metadata-only'
        except Exception as error:
            row['error'] = repr(error)
        out.append(row)
    result = _sanitize_rc(
        {
            'icons': out,
            'modules': [
                _to_unicode(name)
                for name in list(sys.modules.keys())
                if isinstance(name, _rc_text_types + (bytes,))
                and _to_unicode(name).startswith('com.data.cdata.')
                and ('jiejie' in _to_unicode(name).lower() or 'card' in _to_unicode(name).lower())
            ],
        }
    )
    _atomic_write_utf8(
        os.path.join(root, 'result-v4.json'),
        json.dumps(result, ensure_ascii=False, allow_nan=False),
    )
except Exception:
    _atomic_write_utf8(os.path.join(root, 'error.txt'), traceback.format_exc())
