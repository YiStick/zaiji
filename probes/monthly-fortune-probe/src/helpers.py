# 月度运势只读探针公共辅助：受限序列化（含非有限浮点拦截）、静态代码摘要与模块扫描。
import sys
import types

try:
    _STR = (basestring,)
    _NUM = (int, long, float)
    _INT = (int, long)
except NameError:
    _STR = (str,)
    _NUM = (int, float)
    _INT = (int,)

_KEYS = ('yunshi', 'yslb', 'lbw', 'month', 'fortune', 'shop', 'mall', 'gift', 'libao', 'pay')
_PLAYER_KEYS = _KEYS + ('buy', 'free', 'card', 'vip', 'yueka')
_CODE_KEYS = ('yunshi', 'yslb', 'lbw', 'month_card', 'monthcard', 'month_gift', 'fortune', 'libao')
_REDACT = ('password', 'token', 'cookie', 'session', 'ticket', 'login', 'credential', 'account')
_FRAME_TOKENS = tuple(str(fid) for fid in (901114, 901246, 901504, 901133, 901139))


def _safe_text(value, limit=300):
    """安全转为可 JSON 序列化的短文本（兼容 UTF-8 与 GBK 字节串）。"""
    if isinstance(value, bytes):
        for enc in ('utf-8', 'gbk'):
            try:
                return value.decode(enc)[:limit]
            except Exception:
                pass
        return value.decode('utf-8', 'replace')[:limit]
    if isinstance(value, _STR):
        return value[:limit]
    try:
        text = repr(value)
    except Exception as error:
        text = '<repr error: %r>' % (error,)
    return _safe_text(text, limit)


def _snap(value, depth=0, max_items=80):
    """受限递归序列化未知对象并过滤 NaN/Infinity 浮点数。"""
    if depth > 4:
        return {'__truncated__': type(value).__name__}
    if value is None or isinstance(value, bool) or isinstance(value, _INT):
        return value
    if isinstance(value, float):
        return (
            value if (value == value and value != float('inf') and value != float('-inf')) else None
        )
    if isinstance(value, _STR + (bytes,)):
        return _safe_text(value, 300)
    if isinstance(value, (list, tuple, set)):
        seq = list(value)
        rows = [_snap(item, depth + 1, 40) for item in seq[:max_items]]
        if len(seq) > max_items:
            rows.append({'__remaining__': len(seq) - max_items})
        return rows
    if hasattr(value, 'items'):
        rows, count = {}, 0
        try:
            pairs = list(value.items())
        except Exception as error:
            return {'__error__': _safe_text(error)}
        for key, item in pairs:
            key_text = _safe_text(key, 80)
            if any(word in key_text.lower() for word in _REDACT):
                continue
            if count >= max_items:
                rows['__remaining__'] = len(pairs) - count
                break
            rows[key_text] = _snap(item, depth + 1, 40)
            count += 1
        return rows
    return {'__type__': type(value).__name__, 'repr': _safe_text(value, 180)}


def _code_summary(obj):
    fn = getattr(obj, '__func__', getattr(obj, 'im_func', obj))
    code = getattr(fn, '__code__', getattr(fn, 'func_code', None))
    if code is None:
        return None
    consts = []
    for item in code.co_consts[:80]:
        if isinstance(item, types.CodeType):
            continue
        if item is None or isinstance(item, (bool,) + _INT):
            consts.append(item)
        elif isinstance(item, float):
            if item == item and item != float('inf') and item != float('-inf'):
                consts.append(item)
        elif isinstance(item, _STR + (bytes,)):
            consts.append(_safe_text(item, 120))
    return {'names': [_safe_text(n, 80) for n in code.co_names[:80]], 'consts': consts}


def _scan_cdata_hits(table, buy_keys):
    hits = {}
    try:
        pairs = list(table.items())[:500]
    except Exception:
        return hits
    for key, row in pairs:
        if len(hits) >= 12:
            break
        ktext = _safe_text(key, 40)
        rtext = _safe_text(row, 400)
        if ktext in buy_keys or any(tok in rtext for tok in _FRAME_TOKENS):
            hits[ktext] = _snap(row, 0, 20)
    return hits


def _inspect_modules(buy_keys):
    cdata_names, logic_names, cdata_samples, code_summaries = [], [], {}, {}
    raw_names = [
        _safe_text(n, 200) for n in list(sys.modules.keys()) if isinstance(n, _STR + (bytes,))
    ]
    for mod_name in sorted(raw_names):
        lower = mod_name.lower()
        if not any(token in lower for token in _KEYS):
            continue
        mod = sys.modules.get(mod_name)
        if mod is None:
            continue
        if mod_name.startswith('com.data.cdata.'):
            cdata_names.append(mod_name)
            if len(cdata_samples) < 30:
                table = getattr(mod, 'data', None)
                info = {'members': [m for m in dir(mod) if not m.startswith('_')][:30]}
                if table is not None and hasattr(table, 'items'):
                    info['total'] = len(table) if hasattr(table, '__len__') else None
                    info['sample'] = _snap(table, 0, 6)
                    matched = _scan_cdata_hits(table, buy_keys)
                    if matched:
                        info['matched_rows'] = matched
                cdata_samples[mod_name] = info
        elif mod_name.startswith(('com.', 'module.', 'module_new.')):
            logic_names.append(mod_name)
        if any(token in lower for token in _CODE_KEYS) and len(code_summaries) < 60:
            for attr in dir(mod):
                if attr.startswith('__') or len(code_summaries) >= 60:
                    continue
                target = getattr(mod, attr, None)
                summary = _code_summary(target)
                if summary is not None:
                    code_summaries['%s.%s' % (mod_name, attr)] = summary
                elif isinstance(target, type):
                    for mname in dir(target):
                        if mname.startswith('__') or len(code_summaries) >= 60:
                            continue
                        if any(
                            k in mname.lower() for k in _PLAYER_KEYS + ('count', 'limit', 'get')
                        ):
                            msum = _code_summary(getattr(target, mname, None))
                            if msum is not None:
                                code_summaries['%s.%s.%s' % (mod_name, attr, mname)] = msum
    return {
        'cdata_modules': cdata_names,
        'logic_modules': logic_names,
        'cdata_samples': cdata_samples,
        'code_summaries': code_summaries,
    }


_MF_HELPERS = {
    'STR': _STR,
    'NUM': _NUM,
    'INT': _INT,
    'PLAYER_KEYS': _PLAYER_KEYS,
    'CODE_KEYS': _CODE_KEYS,
    'safe_text': _safe_text,
    'snap': _snap,
    'code_summary': _code_summary,
    'inspect_modules': _inspect_modules,
}
