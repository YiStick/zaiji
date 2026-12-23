/** @file 为真实评分函数提供小型合成库存，不代表游戏御魂成长或合法主属性样本。 */
import type { SoulRecord } from '../src/shared/types/account-types';
import type { SearchOptions } from '../src/features/soul-calculator/model/search-types';
import type { EvaluationProfile, TeamTaskPool } from '../src/features/soul-calculator/evaluation';

/** 构造普通御魂。@param uid 实例。@param slot 位置。@param attrs 副属性。@returns 可单独追踪的合成实例。 */
export function evaluationSoul(
  uid: string | number,
  slot: number,
  attrs: Record<string, number> = {},
): SoulRecord {
  return {
    uid,
    equipId: (10 + slot) * 10000 + 6,
    suitId: '300010',
    strongLevel: 15,
    baseAttrs: { attackAdditionVal: 0 },
    randomAttrs: attrs,
  };
}

/** 构造六件。@param prefix 实例前缀。@param attrs 第一件副属性。@returns 不重复的完整配装。 */
export function evaluationPieces(prefix: string, attrs: Record<string, number> = {}): SoulRecord[] {
  return Array.from({ length: 6 }, (_, index) =>
    evaluationSoul(`${prefix}-${index + 1}`, index + 1, index ? {} : attrs),
  );
}

/** 构造任务。@param id 任务。@param options 面板或限制覆盖。@returns 同一合成快照的真实核算输入。 */
export function evaluationProfile(
  id = '输出',
  options: Partial<SearchOptions> = {},
): EvaluationProfile {
  return {
    id,
    snapshotId: '合成账号/快照一',
    target: { kind: 'metric', metric: 'attack' },
    options: {
      base: {
        attack: 1000,
        hp: 10000,
        defense: 400,
        speed: 100,
        crit: 0.1,
        critDamage: 1.5,
        effectHit: 0,
        effectResist: 0,
      },
      extra: {
        attack: 0,
        hp: 0,
        defense: 0,
        speed: 0,
        crit: 0,
        critDamage: 0,
        effectHit: 0,
        effectResist: 0,
        attackRate: 0,
        hpRate: 0,
        defenseRate: 0,
      },
      metric: 'attack',
      constraints: [],
      sets: [],
      mainAttrs: {},
      maxLevel: true,
      sixStarOnly: true,
      limit: 1000,
      ...options,
    },
  };
}

/** 构造任务池。@param id 任务。@param candidates 六件候选。@param floor 保底。@returns 有限备选范围。 */
export function evaluationPool(id: string, candidates: SoulRecord[][], floor = 1000): TeamTaskPool {
  return { profile: evaluationProfile(id), candidates, floor, coverage: 'limited' };
}

/** 换一颗保留其余实例。@param pieces 原配装。@param soul 新实例。@returns 按位置替换的新数组。 */
export function replaceEvaluationSoul(pieces: SoulRecord[], soul: SoulRecord): SoulRecord[] {
  return pieces.map((piece) => (piece.equipId === soul.equipId ? soul : piece));
}
