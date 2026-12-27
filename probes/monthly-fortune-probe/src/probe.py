# 月度运势礼包只读探针主流程：实时字典快照采样并在内存严格序列化后原子落盘 JSON。
import json
import os
import sys

_H = globals()['_MF_HELPERS']
_MONTHLY_FRAMES = (
    (1, 901114, 901246, 901504),
    (2, 901117, 901261, 901507),
    (3, 901127, 901264, 901517),
    (4, 901131, 901269, 901518),
    (5, 901133, 901273, 901519),
    (6, 901138, 901288, 901650),
    (7, 901139, 901299, 901666),
    (8, 901150, 901306, 901681),
    (9, 901155, 901313, 901696),
    (10, 901161, 901325, 901723),
    (11, 901167, 901333, 901733),
    (12, 901175, 901338, 901741),
)
_ALL_FRAME_IDS = set(fid for row in _MONTHLY_FRAMES for fid in row[1:])


def _is_small_int(value):
    return isinstance(value, _H['INT']) and not isinstance(value, bool) and 0 <= value <= 30


def _looks_like_12_months(value):
    if isinstance(value, (list, tuple)) and len(value) == 12:
        return sum(1 for item in list(value) if _is_small_int(item)) >= 6
    if isinstance(value, dict) and 1 <= len(value) <= 24:
        pairs = list(value.items())
        month_keys, frame_hits = 0, 0
        for key, item in pairs:
            text = _H['safe_text'](key, 32)
            if text.isdigit():
                num = int(text)
                if 1 <= num <= 12:
                    month_keys += 1
                elif num in _ALL_FRAME_IDS:
                    frame_hits += 1
            elif isinstance(item, (list, tuple)) and len(item) == 12:
                if sum(1 for sub in list(item) if _is_small_int(sub)) >= 6:
                    return True
        return frame_hits >= 2 or (month_keys >= 4 and len(pairs) <= 15)
    return False


def _inspect_player(player):
    safe_text = _H['safe_text']
    snap = _H['snap']
    looks_like_12 = _looks_like_12_months
    code_summary = _H['code_summary']
    player_keys = _H['PLAYER_KEYS']
    code_keys = _H['CODE_KEYS']
    hashable_types = _H['STR'] + _H['INT']

    records = getattr(player, 'recordparam', None)
    records = records if isinstance(records, dict) else {}
    record_pairs = list(records.items())
    buy_info = getattr(player, 'buy_info', None)
    skip_names = ('buy_info', 'recordparam', 'currency', 'heroes', 'inventory')
    matched_attrs, shape_attrs, method_codes = {}, {}, {}

    for name in dir(player):
        if name.startswith('_') or name in skip_names:
            continue
        lower = name.lower()
        try:
            value = getattr(player, name)
        except Exception as error:
            if any(token in lower for token in player_keys):
                matched_attrs[name] = {'error': safe_text(error)}
            continue
        if callable(value):
            if any(token in lower for token in code_keys) and len(method_codes) < 30:
                summary = code_summary(value)
                if summary is not None:
                    method_codes[name] = summary
            continue
        if any(token in lower for token in player_keys) and len(matched_attrs) < 80:
            matched_attrs[name] = {'type': type(value).__name__, 'value': snap(value, 0, 40)}
        elif looks_like_12(value) and len(shape_attrs) < 30:
            shape_attrs[name] = {'type': type(value).__name__, 'value': snap(value, 0, 24)}

    param_hits, rec_key_hits, rec_shape_hits = {}, {}, {}
    pdef_mod = sys.modules.get('com.param_def')
    pdef = getattr(pdef_mod, 'ParamNameDef', None) if pdef_mod is not None else None
    if pdef is not None:
        for pname in dir(pdef):
            if pname.startswith('_'):
                continue
            pval = getattr(pdef, pname, None)
            combined = ('%s %s' % (pname, safe_text(pval, 60))).lower()
            if any(token in combined for token in player_keys):
                in_rec = isinstance(pval, hashable_types) and (pval in records)
                param_hits[pname] = {
                    'param': snap(pval, 0, 8),
                    'in_recordparam': in_rec,
                    'value': snap(records[pval], 0, 30) if in_rec else None,
                }

    for rkey, rval in record_pairs:
        rk_text = safe_text(rkey, 80)
        if any(token in rk_text.lower() for token in player_keys):
            rec_key_hits[rk_text] = {'type': type(rval).__name__, 'value': snap(rval, 0, 40)}
        elif looks_like_12(rval) and len(rec_shape_hits) < 40:
            rec_shape_hits[rk_text] = {'type': type(rval).__name__, 'value': snap(rval, 0, 24)}

    currency = getattr(player, 'currency', {})
    currency = currency if isinstance(currency, dict) else {}
    monthly_frames = []
    for month, f1, f2, f3 in _MONTHLY_FRAMES:
        vals = [snap(currency.get(fid), 0, 4) for fid in (f1, f2, f3)]
        owned = sum(
            1 for v in vals if isinstance(v, _H['INT']) and not isinstance(v, bool) and v > 0
        )
        monthly_frames.append(
            {'month': month, 'ids': [f1, f2, f3], 'values': vals, 'owned_tier_count': owned}
        )

    ach_dict = getattr(player, 'AchieveDict', {})
    perm_ach = ach_dict.get(False, {}) if isinstance(ach_dict, dict) else {}
    achievements = {}
    if isinstance(perm_ach, dict):
        for aid in (70107, 70110, 70111):
            item = perm_ach.get(aid)
            if item is not None:
                achievements[str(aid)] = {
                    'current': snap(getattr(item, 'curCount', None), 0, 4),
                    'total': snap(getattr(item, 'totalCount', None), 0, 4),
                    'finished': bool(getattr(item, 'isfinish', False)),
                    'claimed': bool(getattr(item, 'isgetreward', False)),
                }

    return {
        'buy_info': snap(buy_info, 0, 200),
        'matched_attrs': matched_attrs,
        'shape_12_attrs': shape_attrs,
        'method_codes': method_codes,
        'param_def_hits': param_hits,
        'recordparam_total_keys': len(record_pairs),
        'recordparam_key_hits': rec_key_hits,
        'recordparam_12_shape_hits': rec_shape_hits,
        'monthly_frames': monthly_frames,
        'achievements': achievements,
    }


out = {'ok': False, 'pid': os.getpid()}
try:
    globals_mod = sys.modules.get('Globals')
    player = getattr(globals_mod, 'player1', None) if globals_mod is not None else None
    if type(player).__name__ != 'ClientAvatar':
        out['error'] = 'Globals.player1 is not a ClientAvatar'
    else:
        raw_buy = getattr(player, 'buy_info', None)
        buy_keys = (
            set(_H['safe_text'](k, 40) for k in list(raw_buy.keys()))
            if isinstance(raw_buy, dict)
            else set()
        )
        out['modules'] = _H['inspect_modules'](buy_keys)
        out['player'] = _inspect_player(player)
        out['ok'] = True
except Exception as error:
    out['error'] = _H['safe_text'](error, 400)

probe_root = globals().get('__probe_root__', '.')
output_path = os.path.join(probe_root, 'monthly-fortune-probe-%d.json' % os.getpid())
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
