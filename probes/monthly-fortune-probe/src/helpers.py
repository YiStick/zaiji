# 月度运势只读探针公共辅助：受限序列化、12 月形态识别、静态代码摘要与模块扫描。
# 由 lib.rs 拼接于 probe.py 之前执行，严禁调用任何游戏修改或联网方法。
import sys
import types

try:
    # _STR、_NUM、_INT 兼容游戏宿主 Python 2 与离线校验 Python 3。
    _STR = (basestring,)
    _NUM = (int, long, float)
    _INT = (int, long)
except NameError:
    _STR = (str,)
    _NUM = (int, float)
    _INT = (int,)

# _KEYS 为模块与配置表筛选关键词；_CODE_KEYS 筛选需提取静态代码摘要的模块。
_KEYS = ('yunshi', 'yslb', 'lbw', 'month', 'fortune', 'shop', 'mall', 'gift', 'libao', 'pay')
_PLAYER_KEYS = _KEYS + ('buy', 'free', 'card', 'vip', 'yueka')
_CODE_KEYS = ('yunshi', 'yslb', 'lbw', 'month_card', 'monthcard', 'month_gift', 'fortune', 'libao')
_REDACT = ('password', 'token', 'cookie', 'session', 'ticket', 'login', 'credential', 'account')
# _FRAME_TOKENS 用于在配置表样本中快速定位含月度运势头像框编号的行。
_FRAME_TOKENS = tuple(str(fid) for fid in (901114, 901246, 901504, 901133, 901139))


def _safe_text(value, limit=300):
    """安全转为可 JSON 序列化的短文本；value 为原始对象，limit 为最大字符数。"""
    if isinstance(value, bytes) and not isinstance(value, str):
        value = repr(value)
    if isinstance(value, str):
        try:
            value.encode('utf-8') if sys.version_info[0] >= 3 else value.decode('utf-8')
        except Exception:
            value = repr(value)
        return value[:limit]
    if isinstance(value, _STR):
        return value[:limit]
    try:
        text = repr(value)
    except Exception as error:
        text = '<repr error: %r>' % (error,)
    return _safe_text(text, limit)


def _snap(value, depth=0, max_items=80):
    """受限递归序列化未知对象；value 为目标值，depth 为层级，max_items 为单层上限。"""
    if depth > 4:
        return {'__truncated__': type(value).__name__}
    if value is None or isinstance(value, bool) or isinstance(value, _NUM):
        return value
    if isinstance(value, _STR):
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
    """提取函数或方法的静态 co_names 与常量，不执行目标函数；obj 为候选函数对象。"""
    fn = getattr(obj, '__func__', getattr(obj, 'im_func', obj))
    code = getattr(fn, '__code__', getattr(fn, 'func_code', None))
    if code is None:
        return None
    consts = []
    for item in code.co_consts[:80]:
        if isinstance(item, types.CodeType):
            continue
        if item is None or isinstance(item, (bool,) + _NUM):
            consts.append(item)
        elif isinstance(item, _STR):
            consts.append(_safe_text(item, 120))
    return {'names': [_safe_text(n, 80) for n in code.co_names[:80]], 'consts': consts}


def _scan_cdata_hits(table, buy_keys):
    """扫描配置表前 500 行中命中 buy_info 键或运势框编号的行；table 为表，buy_keys 为键集。"""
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
    """扫描已加载 sys.modules 中的配置表与逻辑模块，并提取运势相关函数静态代码摘要。"""
    cdata_names, logic_names, cdata_samples, code_summaries = [], [], {}, {}
    for mod_name in sorted(sys.modules.keys()):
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


# _MF_HELPERS 供拼接后的 probe.py 统一读取，避免跨文件未声明符号告警。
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
