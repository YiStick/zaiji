/** @file 汇总两份快照中可验证的成长指标，缺失分类不当作零。 */
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { splitCharacters } from '../../characters/characters.ts';

/** 一项可对比的记录指标。 */
export interface GrowthMetric {
  /** 指标所属主题。 */
  category: '角色' | '式神' | '御魂' | '资源';
  /** 展示给玩家的指标名称。 */
  name: string;
  /** 较早快照的数值，空值表示未读取。 */
  before: number | null;
  /** 较新快照的数值，空值表示未读取。 */
  after: number | null;
}

/**
 * 汇总已读取的指标，分类失败时保留未知状态。
 * @param snapshot 某一次账号快照。
 * @returns 适合逐项对比的数值数组。
 */
function values(snapshot: AccountSnapshot): (number | null)[] {
  /** heroes 与 souls 在相应分类失败时不参与计数。 */
  const heroes = snapshot.errors?.heroes ? null : snapshot.heroes;
  const souls = snapshot.errors?.souls ? null : snapshot.souls;
  return [
    snapshot.signTotal ?? null,
    snapshot.gracefulScore ?? null,
    snapshot.pvpScore ?? null,
    heroes ? splitCharacters(heroes).heroes.length : null,
    souls?.length ?? null,
    souls && souls.every((item) => typeof item.strongLevel === 'number')
      ? souls.filter((item) => item.strongLevel === 15).length
      : null,
    snapshot.errors?.realm_cards ? null : (snapshot.realm_cards?.length ?? null),
  ];
}

/**
 * 比较两个快照，按展示主题提供原始数值。
 * @param before 较早的快照。
 * @param after 较新的快照。
 * @returns 成长指标列表。
 */
export function compareSnapshots(before: AccountSnapshot, after: AccountSnapshot): GrowthMetric[] {
  /** definitions 指定已支持的指标；oldValues 和 newValues 对应两次真实读取。 */
  const definitions: [GrowthMetric['category'], string][] = [
    ['角色', '累计签到'],
    ['角色', '风姿度'],
    ['角色', '斗技积分'],
    ['式神', '式神数量'],
    ['御魂', '御魂总数'],
    ['御魂', '+15 御魂'],
    ['资源', '结界卡数量'],
  ];
  const oldValues = values(before),
    newValues = values(after);
  return definitions.map(([category, name], index) => ({
    category,
    name,
    before: oldValues[index],
    after: newValues[index],
  }));
}
