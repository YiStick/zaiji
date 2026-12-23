/** @file 从完整预设建立实际占用保护；缺失绑定不能当作没有用途。 */
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { parseTeamPresets } from '../../team-presets/validation';

/** 库存身份只接受非空字符串或安全整数。@param value 原始实例标识。@returns 标识或空。 */
export function soulUid(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value;
  return typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : null;
}

/** 汇总所有预设占用。@param snapshot 当前快照。@returns 保护标识、覆盖缺口与队伍数量。 */
export function presetProtection(snapshot: AccountSnapshot) {
  /** used 保存全部预设占用，reasons 保留覆盖缺口；presets 是本次读取资料。 */
  const used = new Set<string>();
  const reasons: string[] = [];
  const state = parseTeamPresets(snapshot.team_presets);
  const presets = state.status === 'ready' ? state.data : null;
  if (!presets || presets.equipmentError !== null) reasons.push('预设绑定资料未完整读取');
  /** inventory 用于核对预设引用是否真实存在。 */
  const inventory = new Set((snapshot.souls ?? []).map((soul) => soulUid(soul.uid)));
  for (const team of presets?.teams ?? []) {
    for (const hero of team.heroUids) {
      if (hero === null) continue;
      /** loadout 是对应实例的明确绑定，不能从当前装备猜回退。 */
      const loadout = team.loadouts[hero];
      if (!loadout || !['preset', 'none'].includes(loadout.source)) {
        reasons.push(`预设「${team.name}」存在未知绑定`);
        continue;
      }
      if (loadout.source === 'none') continue;
      if (!loadout.uids || loadout.uids.length !== 6 || loadout.uids.some((uid) => !uid)) {
        reasons.push(`预设「${team.name}」六件绑定不完整`);
      }
      for (const uid of loadout.uids ?? []) {
        if (uid === null) continue;
        used.add(uid);
        if (!inventory.has(uid)) reasons.push(`预设「${team.name}」有御魂不在本次库存`);
      }
    }
  }
  return {
    used,
    reasons: [...new Set(reasons)],
    count: presets?.teams.length ?? 0,
    invalid: state.status === 'invalid',
  };
}
