# 解析单次只读局部采集域请求（scopes-{pid}.json），缺省或全选时执行全量 8 域读取。
import json
import os

ALLOWED_READ_SCOPES = (
    'profile',
    'resources',
    'shikigami',
    'souls',
    'presets',
    'realm',
    'cosmetics',
    'activity',
)


def _normalize_scope_items(items):
    """过滤并去重合法数据域名称；为空或覆盖全部 8 域时返回 None（全量读取）。"""
    if not isinstance(items, (list, tuple, set)):
        return None
    valid = set()
    for raw in items:
        if isinstance(raw, string_types):
            key = raw.strip()
            if key in ALLOWED_READ_SCOPES:
                valid.add(key)
    if not valid or len(valid) == len(ALLOWED_READ_SCOPES):
        return None
    return valid


def resolve_active_scopes(root, pid, injected_scopes=None):
    """优先消费内存注入域或单次请求文件 scopes-{pid}.json，读取后立即清理。"""
    if injected_scopes is not None:
        return _normalize_scope_items(injected_scopes)
    req_path = os.path.join(root, 'scopes-%d.json' % pid)
    if not os.path.isfile(req_path):
        return None
    payload = None
    try:
        with open(req_path, 'r') as req_file:
            payload = json.load(req_file)
    except Exception:
        payload = None
    try:
        os.remove(req_path)
    except Exception:
        pass
    if isinstance(payload, dict):
        return _normalize_scope_items(payload.get('scopes'))
    return None
