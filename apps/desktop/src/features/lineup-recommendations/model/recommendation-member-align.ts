/**
 * @file 为内置已核实配装执行成员槽位对齐，兼容原稿未标注成员的阵容与双号同名式神。
 */
import type { RawMemberLoadout } from './recommendation-loadouts';
import type { RecommendationMember } from './recommendation-types';

/** 单槽位配装对齐结果，标记是否需要使用配装中的真实式神身份替换占位槽位。 */
export interface AlignedMemberSlot {
  /** 原稿槽位基础对象（原稿未标注成员时为 null）。 */
  readonly base: RecommendationMember | null;
  /** 匹配到的配装条目（无匹配时为 undefined）。 */
  readonly loadout: RawMemberLoadout | undefined;
  /** 是否以 `loadout.memberName` 替换原稿槽位的式神名称与头像。 */
  readonly replaceIdentity: boolean;
}

/**
 * 在未占用配装中按显式槽位序号、规范名与斜线备选匹配原稿槽位。
 * @param baseMembers 原稿基础成员列表。
 * @param loadouts 配装成员列表。
 * @returns 每个原稿槽位命中的配装数组及已占用下标集合。
 */
function matchNamedSlots(
  baseMembers: readonly RecommendationMember[],
  loadouts: readonly RawMemberLoadout[],
): {
  readonly matched: Array<RawMemberLoadout | undefined>;
  readonly used: Set<number>;
} {
  const matched: Array<RawMemberLoadout | undefined> = baseMembers.map(() => undefined);
  const used = new Set<number>();

  /** claim 占用指定配装下标并记录命中。 */
  const claim = (slotIndex: number, loadoutIndex: number): boolean => {
    if (loadoutIndex < 0 || used.has(loadoutIndex)) return false;
    used.add(loadoutIndex);
    matched[slotIndex] = loadouts[loadoutIndex];
    return true;
  };

  for (let i = 0; i < baseMembers.length; i++) {
    const idx = loadouts.findIndex((item, pos) => !used.has(pos) && item.slotIndex === i);
    if (idx >= 0) claim(i, idx);
  }
  for (let i = 0; i < baseMembers.length; i++) {
    if (matched[i]) continue;
    const member = baseMembers[i];
    const exactIdx = loadouts.findIndex(
      (item, pos) =>
        !used.has(pos) && item.slotIndex === undefined && item.memberName === member.name,
    );
    if (exactIdx >= 0 && claim(i, exactIdx)) continue;
    const alternatives = member.name.split(' / ').map((part) => part.trim());
    const altIdx = loadouts.findIndex(
      (item, pos) =>
        !used.has(pos) &&
        item.slotIndex === undefined &&
        Boolean(item.memberName) &&
        alternatives.includes(item.memberName!),
    );
    if (altIdx >= 0) claim(i, altIdx);
  }
  return { matched, used };
}

/**
 * 为内置已核实配装执行严格槽位对齐；若原稿未标注成员则直接按配装顺序展示核实式神。
 * @param baseMembers 原稿基础成员列表。
 * @param loadouts 内置配装条目列表。
 * @returns 对齐后的成员槽位列表。
 */
export function alignBuiltinMemberSlots(
  baseMembers: readonly RecommendationMember[],
  loadouts: readonly RawMemberLoadout[] | undefined,
): readonly AlignedMemberSlot[] {
  if (!loadouts || loadouts.length === 0) {
    return baseMembers.map((base) => ({ base, loadout: undefined, replaceIdentity: false }));
  }
  if (baseMembers.length === 0) {
    return loadouts.map((loadout) => ({ base: null, loadout, replaceIdentity: true }));
  }
  const { matched, used } = matchNamedSlots(baseMembers, loadouts);
  for (let i = 0; i < baseMembers.length; i++) {
    if (matched[i]) continue;
    if (baseMembers[i].role !== 'flexible' && baseMembers[i].role !== 'unknown') continue;
    const restIdx = loadouts.findIndex(
      (item, pos) => !used.has(pos) && item.slotIndex === undefined,
    );
    if (restIdx >= 0) {
      used.add(restIdx);
      matched[i] = loadouts[restIdx];
    }
  }
  return baseMembers.map((base, idx) => ({
    base,
    loadout: matched[idx],
    replaceIdentity: base.role === 'unknown' && Boolean(matched[idx]?.memberName),
  }));
}
