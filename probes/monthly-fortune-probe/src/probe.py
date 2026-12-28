# 月度运势礼包只读探针主流程：实时字典快照采样并在内存严格序列化后原子落盘 JSON。
import json
import os
import sys

try:
    import thread as _mf_thread
except ImportError:
    import _thread as _mf_thread

_H = globals()['_MF_HELPERS']


def _sanitize_mf_tree(obj, depth=0):
    """递归消毒采样树，转换非 UTF-8 字节串并剔除 NaN/Inf 防落盘异常。"""
    if depth > 20 or obj is None or isinstance(obj, bool):
        return obj if depth <= 20 else None
    if isinstance(obj, _H['INT']):
        return obj
    if isinstance(obj, float):
        return obj if (obj == obj and obj != float('inf') and obj != float('-inf')) else None
    if isinstance(obj, _H['STR'] + (bytes,)):
        return _H['safe_text'](obj, 400)
    if isinstance(obj, (list, tuple)):
        return [_sanitize_mf_tree(v, depth + 1) for v in list(obj)]
    if isinstance(obj, dict):
        return dict(
            (_H['safe_text'](k, 120), _sanitize_mf_tree(v, depth + 1)) for k, v in list(obj.items())
        )
    return _H['safe_text'](obj, 300)


_MONTHLY_FRAMES = tuple(
    tuple(int(n) for n in row.split(','))
    for row in (
        '1,901114,901246,901504|2,901117,901261,901507|3,901127,901264,901517|'
        '4,901131,901269,901518|5,901133,901273,901519|6,901138,901288,901650|'
        '7,901139,901299,901666|8,901150,901306,901681|9,901155,901313,901696|'
        '10,901161,901325,901723|11,901167,901333,901733|12,901175,901338,901741'
    ).split('|')
)
_ALL_FRAME_IDS = set(fid for row in _MONTHLY_FRAMES for fid in row[1:])


def _is_small_int(value):
    return isinstance(value, _H['INT']) and not isinstance(value, bool) and 0 <= value <= 30


def _looks_like_12_months(value):
    """判定容器是否具备 12 月度运势礼包进度特征。"""
    if isinstance(value, (list, tuple)) and len(value) == 12:
        return sum(1 for item in list(value) if _is_small_int(item)) >= 6
    if isinstance(value, dict) and 1 <= len(value) <= 24:
        pairs = list(value.items())
        month_keys, frame_hits = 0, 0
        for key, item in pairs:
            text = _H['safe_text'](key, 32)
            if text.isdigit():
                num = int(text)
                month_keys += int(1 <= num <= 12)
                frame_hits += int(num in _ALL_FRAME_IDS)
            elif isinstance(item, (list, tuple)) and len(item) == 12:
                if sum(1 for sub in list(item) if _is_small_int(sub)) >= 6:
                    return True
        return frame_hits >= 2 or (month_keys >= 4 and len(pairs) <= 15)
    return False


def _inspect_player(player):
    """只读提取 ClientAvatar 上与月度运势相关的属性、头像框与成就快照。"""
    safe_text, snap, code_summary = _H['safe_text'], _H['snap'], _H['code_summary']
    pkeys, ckeys, htypes = _H['PLAYER_KEYS'], _H['CODE_KEYS'], _H['STR'] + _H['INT']
    raw_rec = getattr(player, 'recordparam', None)
    records = raw_rec if isinstance(raw_rec, dict) else {}
    record_pairs = list(records.items())
    matched_attrs, shape_attrs, method_codes = {}, {}, {}
    skip_set = set('buy_info recordparam currency heroes inventory'.split())

    for name in dir(player):
        if name.startswith('_') or name in skip_set:
            continue
        lower = name.lower()
        try:
            val = getattr(player, name)
        except Exception as err:
            if any(t in lower for t in pkeys):
                matched_attrs[name] = {'error': safe_text(err)}
            continue
        if callable(val):
            hit = code_summary(val) if any(t in lower for t in ckeys) else None
            if hit is not None and len(method_codes) < 30:
                method_codes[name] = hit
        elif any(t in lower for t in pkeys) and len(matched_attrs) < 80:
            matched_attrs[name] = {'type': type(val).__name__, 'value': snap(val, 0, 40)}
        elif _looks_like_12_months(val) and len(shape_attrs) < 30:
            shape_attrs[name] = {'type': type(val).__name__, 'value': snap(val, 0, 24)}

    param_hits, rec_key_hits, rec_shape_hits = {}, {}, {}
    pdef = getattr(sys.modules.get('com.param_def'), 'ParamNameDef', None)
    for pname in dir(pdef) if pdef is not None else ():
        if not pname.startswith('_'):
            pval = getattr(pdef, pname, None)
            if any(t in ('%s %s' % (pname, safe_text(pval, 60))).lower() for t in pkeys):
                in_rec = isinstance(pval, htypes) and (pval in records)
                rec_val = snap(records[pval], 0, 30) if in_rec else None
                param_hits[pname] = {
                    'param': snap(pval, 0, 8),
                    'in_recordparam': in_rec,
                    'value': rec_val,
                }

    for rkey, rval in record_pairs:
        rk = safe_text(rkey, 80)
        if any(t in rk.lower() for t in pkeys):
            rec_key_hits[rk] = {'type': type(rval).__name__, 'value': snap(rval, 0, 40)}
        elif _looks_like_12_months(rval) and len(rec_shape_hits) < 40:
            rec_shape_hits[rk] = {'type': type(rval).__name__, 'value': snap(rval, 0, 24)}

    raw_cur = getattr(player, 'currency', {})
    cur = raw_cur if isinstance(raw_cur, dict) else {}
    int_t = _H['INT']
    monthly_frames = []
    for month, f1, f2, f3 in _MONTHLY_FRAMES:
        vals = [snap(cur.get(fid), 0, 4) for fid in (f1, f2, f3)]
        cnt = sum(1 for v in vals if isinstance(v, int_t) and not isinstance(v, bool) and v > 0)
        monthly_frames.append(
            {'month': month, 'ids': [f1, f2, f3], 'values': vals, 'owned_tier_count': cnt}
        )

    ach_dict = getattr(player, 'AchieveDict', {})
    perm_ach = ach_dict.get(False, {}) if isinstance(ach_dict, dict) else {}
    achievements = {}
    for aid in (70107, 70110, 70111) if isinstance(perm_ach, dict) else ():
        it = perm_ach.get(aid)
        if it is not None:
            cur_v = snap(getattr(it, 'curCount', None), 0, 4)
            tot_v = snap(getattr(it, 'totalCount', None), 0, 4)
            row = {'current': cur_v, 'total': tot_v}
            row['finished'] = bool(getattr(it, 'isfinish', False))
            row['claimed'] = bool(getattr(it, 'isgetreward', False))
            achievements[str(aid)] = row

    res = {'buy_info': snap(getattr(player, 'buy_info', None), 0, 200)}
    res['matched_attrs'], res['shape_12_attrs'] = matched_attrs, shape_attrs
    res['method_codes'], res['param_def_hits'] = method_codes, param_hits
    res['recordparam_total_keys'] = len(record_pairs)
    res['recordparam_key_hits'], res['recordparam_12_shape_hits'] = rec_key_hits, rec_shape_hits
    res['monthly_frames'], res['achievements'] = monthly_frames, achievements
    return res


pid = os.getpid()
out = {'ok': False, 'pid': pid}
try:
    player = getattr(sys.modules.get('Globals'), 'player1', None)
    if type(player).__name__ != 'ClientAvatar':
        out['error'] = 'Globals.player1 is not a ClientAvatar'
    else:
        rb = getattr(player, 'buy_info', None)
        bk = set(_H['safe_text'](k, 40) for k in list(rb.keys())) if isinstance(rb, dict) else set()
        out['modules'], out['player'] = _H['inspect_modules'](bk), _inspect_player(player)
        out['ok'] = True
except Exception as error:
    out['error'] = _H['safe_text'](error, 400)

root_dir = globals().get('__probe_root__', '.')
output_path = os.path.join(root_dir, 'monthly-fortune-probe-%d.json' % pid)
tmp_path = '%s.%d.%d.tmp' % (output_path, pid, _mf_thread.get_ident())
try:
    clean_out = _sanitize_mf_tree(out)
    raw_bytes = json.dumps(clean_out, ensure_ascii=True, allow_nan=False, indent=2).encode('utf-8')
except Exception as enc_err:
    err_doc = {'ok': False, 'pid': pid, 'error': 'encode: ' + _H['safe_text'](enc_err, 400)}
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
