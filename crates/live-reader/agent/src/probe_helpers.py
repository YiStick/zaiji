# 游戏快照基础字段的安全读取、逐串 UTF-8/GBK 解码、非有限浮点拦截与内存原子落盘辅助。
import json
import os
import sys

try:
    import thread as _helper_thread
except ImportError:
    import _thread as _helper_thread

try:
    string_types = (basestring,)
    numeric_types = (int, long, float)
    _helper_int_types = (int, long)
except NameError:
    string_types = (str,)
    numeric_types = (int, float)
    _helper_int_types = (int,)


def _is_finite_num(val):
    """判定数值是否为非布尔的有限整数或有限浮点数（拦截 NaN 与 ±Infinity）。"""
    if isinstance(val, bool) or not isinstance(val, numeric_types):
        return False
    if isinstance(val, float):
        return val == val and val != float('inf') and val != float('-inf')
    return True


def _decode_text_safe(val):
    """逐个字节串独立按 UTF-8 -> GBK -> UTF-8 replace 解码为文本，兼容国服混合编码昵称。"""
    if isinstance(val, bytes):
        for enc in ('utf-8', 'gbk'):
            try:
                return val.decode(enc)
            except Exception:
                pass
        return val.decode('utf-8', 'replace')
    return val


def _safe_key_text(val):
    """安全将字典键或编号转换为文本，避免 Python 2 下对非 ASCII unicode 调用 str() 崩溃。"""
    if isinstance(val, bytes):
        return _decode_text_safe(val)
    if isinstance(val, string_types):
        return val
    return str(val)


def _get_cdata_module(name):
    """只读获取已加载的 com.data.cdata 子模块，查 __dict__ 防包级惰性 __getattr__ 触发异线程导入。"""
    mod = sys.modules.get('com.data.cdata.' + name)
    if mod is not None:
        return mod
    pkg = sys.modules.get('com.data.cdata')
    pkg_dict = getattr(pkg, '__dict__', None) if pkg is not None else None
    return pkg_dict.get(name) if isinstance(pkg_dict, dict) else None


def scalar(value):
    """仅保留可序列化的基础标量类型，自动解码字节串并过滤 NaN/Infinity。"""
    if value is None or isinstance(value, bool):
        return value
    if isinstance(value, bytes):
        return _decode_text_safe(value)
    if isinstance(value, string_types):
        return value
    if _is_finite_num(value):
        return value
    return None


def field(obj, key):
    try:
        return scalar(getattr(obj, key))
    except Exception:
        return None


def entry(obj, keys):
    return dict((key, field(obj, key)) for key in keys)


def attributes(obj, key):
    """提取御魂主/副属性字典；任一键非字符串或任一数值非有限数时整组返回 None，拒绝静默丢项。"""
    try:
        value = getattr(obj, key)
        if not isinstance(value, dict):
            return None
        cleaned = {}
        for k, v in list(value.items()):
            if not isinstance(k, string_types + (bytes,)) or not _is_finite_num(v):
                return None
            cleaned[_decode_text_safe(k)] = v
        return cleaned
    except Exception:
        return None


def random_attr_rolls(obj):
    try:
        raw = getattr(obj, 'rattr')
        if not isinstance(raw, (list, tuple)):
            return None
        rolls = []
        for item in list(raw):
            if not isinstance(item, (list, tuple)) or len(item) != 2:
                return None
            key, value = item
            if not isinstance(key, string_types + (bytes,)) or not _is_finite_num(value):
                return None
            rolls.append([_decode_text_safe(key), value])
        return rolls
    except Exception:
        return None


def skill_levels(hero):
    try:
        raw = getattr(hero, 'skillList')
    except Exception:
        return None
    if isinstance(raw, dict):
        pairs = list(raw.items())
    elif isinstance(raw, (list, tuple)):
        pairs = list(raw)
    else:
        return None
    result = []
    for item in pairs:
        if not isinstance(item, (list, tuple)) or len(item) != 2:
            return None
        skill_id, level = scalar(item[0]), scalar(item[1])
        if skill_id is None or not _is_finite_num(level):
            return None
        result.append({'skill_id': skill_id, 'level': level})
    return result


def _zaiji_sanitize_json_tree(obj, depth=0):
    """递归消毒输出树：逐串解码字节、非有限浮点与未知引擎代理对象统一降级为 None。"""
    if depth > 32 or obj is None or isinstance(obj, bool):
        return obj if depth <= 32 else None
    if isinstance(obj, _helper_int_types):
        return obj
    if isinstance(obj, float):
        return obj if _is_finite_num(obj) else None
    if isinstance(obj, bytes):
        return _decode_text_safe(obj)
    if isinstance(obj, string_types):
        return obj
    if isinstance(obj, (list, tuple)):
        return [_zaiji_sanitize_json_tree(item, depth + 1) for item in list(obj)]
    if isinstance(obj, dict):
        cleaned = {}
        for k, v in list(obj.items()):
            if isinstance(k, string_types + (bytes,) + _helper_int_types) and not isinstance(
                k, bool
            ):
                cleaned[_safe_key_text(k)] = _zaiji_sanitize_json_tree(v, depth + 1)
        return cleaned
    return None


def _zaiji_atomic_write_json(path, payload):
    """先在内存完成严格标准 JSON 序列化（禁 NaN），再经唯一临时文件原子替换目标文件。"""
    clean = _zaiji_sanitize_json_tree(payload)
    raw = json.dumps(clean, ensure_ascii=True, allow_nan=False).encode('utf-8')
    tid = _helper_thread.get_ident()
    tmp_path = '%s.%d.%d.tmp' % (path, os.getpid(), tid)
    try:
        with open(tmp_path, 'wb') as f:
            f.write(raw)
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
