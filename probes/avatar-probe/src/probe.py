# 只读采样角色头像字段、轮换状态及 recommendhead/head_skin 公共配置结构。
# 严禁调用游戏修改方法或联网接口；输出文件仅保留本机排查，不得提交到 Git。
import json
import os
import sys


def _safe_repr(value, limit=400):
    """安全序列化未知对象摘要；value 为原始对象，limit 为最大字符数。"""
    try:
        text = repr(value)
    except Exception as error:
        text = '<repr error: %r>' % (error,)
    return text[:limit]


def _dump_mapping(mapping, max_items=12):
    """截取字典或 BindictProxy 的前若干项结构摘要；mapping 为目标映射。"""
    if mapping is None or not hasattr(mapping, 'items'):
        return None
    # rows 保存键名与截断后的摘要值，避免导出过大的账号数据。
    rows = {}
    count = 0
    for key, value in mapping.items():
        if count >= max_items:
            break
        rows[str(key)] = _safe_repr(value)
        count += 1
    return rows


def _inspect_config(module_name, extra_keys):
    """检查已加载的公共配置表结构与示例行；module_name 为模块名，extra_keys 为额外查询键。"""
    # module 为游戏内已加载配置模块，缺失时尝试只读导入。
    module = sys.modules.get(module_name)
    if module is None:
        try:
            __import__(module_name)
            module = sys.modules.get(module_name)
        except Exception as error:
            return {'loaded': False, 'error': repr(error)}
    # table 为模块内的 data 映射；sample_rows 保存前 10 条及命中的键。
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
        # 迭代前 10 条记录，核实系统预设头像的真实字段名与资源路径规则。
        keys = list(table.keys())[:10] if hasattr(table, 'keys') else []
        for key in keys:
            row = table.get(key)
            info['sample_rows'][str(key)] = (
                _dump_mapping(row, 24) if hasattr(row, 'items') else _safe_repr(row)
            )
    except Exception as error:
        info['sample_error'] = repr(error)
    for key in extra_keys:
        if key is None:
            continue
        try:
            row = table.get(key)
            info['extra_rows'][str(key)] = (
                _dump_mapping(row, 24) if hasattr(row, 'items') else _safe_repr(row)
            )
        except Exception as error:
            info['extra_rows'][str(key)] = {'error': repr(error)}
    return info


# out 汇总当前账号头像相关属性与配置表结构，不保存账号凭据或背包资产。
out = {'ok': False, 'pid': os.getpid()}
try:
    globals_module = sys.modules.get('Globals')
    player = getattr(globals_module, 'player1', None) if globals_module is not None else None
    if type(player).__name__ != 'ClientAvatar':
        out['error'] = 'Globals.player1 is not a ClientAvatar'
    else:
        # attrs 仅采集已核实或与头像/轮换相关的只读属性，不遍历全量敏感字段。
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
                attrs[name] = {'error': repr(error)}
        # extra_attr_names 列出对象上包含 head/avatar/turn 且非方法的属性名摘要。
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
                extra_attrs[name] = {'error': repr(error)}
        # record_hits 仅过滤 recordparam 中与头像相关的键。
        record_hits = {}
        records = getattr(player, 'recordparam', None)
        if isinstance(records, dict):
            for key, value in records.items():
                lower_key = str(key).lower()
                if any(token in lower_key for token in ('head', 'avatar', 'icon', 'turn')):
                    record_hits[str(key)] = {
                        'type': type(value).__name__,
                        'value': _safe_repr(value, 240),
                    }
        # lookup_keys 收集当前 headSkin 与 headIcon 内的整型值用于反查配置表。
        lookup_keys = [getattr(player, 'headSkin', None)]
        head_icon = getattr(player, 'headIcon', None)
        if hasattr(head_icon, 'values'):
            for item in head_icon.values():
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
    out['error'] = repr(error)

# output_path 按进程编号输出到当前探针目录，已被根 .gitignore 忽略。
output_path = os.path.join(__probe_root__, 'avatar-probe-%d.json' % os.getpid())
with open(output_path, 'w') as output:
    json.dump(out, output, ensure_ascii=True, indent=2)
