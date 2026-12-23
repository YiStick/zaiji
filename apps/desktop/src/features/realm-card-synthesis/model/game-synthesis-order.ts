/** @file 提供游戏方案用途/预期摘要、逆序抢料冲突检测与改写模板牺牲权重。 */
import type { GameSynthesisScheme } from './game-synthesis-code';
import { describeStepExpectation } from './synthesis-expectation';
import type { SynthesisStepExpectation } from './synthesis-expectation';
import type { RealmCardStar, SynthesisMaterialPool } from './synthesis-inventory';
import { DEFAULT_SYNTHESIS_PREFERENCES, keepsFourStar } from './synthesis-preferences';
import type { SynthesisPreferences } from './synthesis-preferences';
import { classifyStepPurpose, describeStepPurpose } from './synthesis-purpose';
import type { SynthesisRecipe, SynthesisStage } from './synthesis-purpose';
import { calculateOutcomeStarRange, classifyRecipeRole } from './synthesis-upgrade-catalog';
import type { RecipeRole } from './synthesis-upgrade-catalog';

/** 单条游戏方案的配方语义、用途与预期产物摘要（无库存时也可独立展示）。 */
export interface GameSchemeSummary {
  /** 配方语义角色：洗卡、分档升星或低效白烧。 */
  readonly role: RecipeRole;
  /** 简短用途标签，例如「保 6 星洗太鼓」「省 5 星冲 6 星」「低效白烧」。 */
  readonly purposeLabel: string;
  /** 一句话解释当前三槽组合的实际作用。 */
  readonly purposeDetail: string;
  /** 依据统一星级公式生成的产物预期；混池或无有效卡种时为空。 */
  readonly expectation: SynthesisStepExpectation | null;
}

/** 游戏内自上而下执行时的逆序抢料冲突。 */
export interface GameSchemeOrderConflict {
  /** 排在前面、可能提前抢料的原方案索引（0 起始）。 */
  readonly earlierIndex: number;
  /** 排在后面、优先级更高的原方案索引（0 起始）。 */
  readonly laterIndex: number;
  /** 冲突发生所在的材料池。 */
  readonly pool: SynthesisMaterialPool;
  /** 两套方案共同争抢的星级列表（降序）。 */
  readonly sharedStars: readonly RealmCardStar[];
  /** 面向玩家的一句话调序建议。 */
  readonly message: string;
}

/** 参与顺序冲突评估的精简方案条目。 */
export interface OrderCheckEntry {
  /** 游戏原方案索引（0 起始）。 */
  readonly index: number;
  /** 方案材料池，混池时为空。 */
  readonly pool: SynthesisMaterialPool | null;
  /** 三个槽位的星级。 */
  readonly stars: SynthesisRecipe;
  /** 配方语义角色。 */
  readonly role: RecipeRole;
  /** 最终处置动作。 */
  readonly action: 'keep' | 'edit' | 'remove' | 'review' | 'standby';
  /** 若匹配到本批步骤则为 1 起始执行序号，否则为空。 */
  readonly assignedOrder: number | null;
}

/** 未分池升星角色的默认标签映射。 */
const UNPOOLED_UPGRADE_LABELS: Readonly<
  Record<Exclude<RecipeRole, 'reroll' | 'inefficient'>, string>
> = {
  'upgrade-6': '冲 6 星升星（待分池）',
  'upgrade-5': '冲 5 星升星（待分池）',
  'upgrade-4': '升 4 星造底卡（待分池）',
  'upgrade-3': '升 3 星蓄水（待分池）',
};

/** 生成单条游戏原方案的用途与确定性预期结果。@param scheme 游戏方案。@param pool 审计出的材料池，混池为空。@param preferences 当前目标偏好。@returns 配方角色、用途文案与预期结果。 */
export function describeGameSchemeSummary(
  scheme: GameSynthesisScheme,
  pool: SynthesisMaterialPool | null,
  preferences: SynthesisPreferences = DEFAULT_SYNTHESIS_PREFERENCES,
): GameSchemeSummary {
  const stars: SynthesisRecipe = [scheme.slots[0].star, scheme.slots[1].star, scheme.slots[2].star];
  const role = classifyRecipeRole(stars);
  const [floor] = calculateOutcomeStarRange(stars);
  if (role === 'inefficient') {
    const stage: SynthesisStage = pool === 'taiyin' ? 'taiyin-reroll' : 'variant-reroll';
    const purposeDetail =
      floor === 6
        ? '6 星已达最高星，投入多余高星不会再升星，建议改用 1–3 星低星辅料洗卡。'
        : floor >= 4
          ? '平均星级不足以升星且非一高两低洗卡，会白消耗高星，建议调整槽位星级。'
          : '三槽无法升至更高星级且不出留用卡，建议改用有效升 3/4 星配方。';
    return {
      role,
      purposeLabel: '低效白烧',
      purposeDetail,
      expectation: pool ? describeStepExpectation(stage, pool, stars, preferences, 1) : null,
    };
  }
  if (!pool) {
    return {
      role,
      purposeLabel: role === 'reroll' ? `${floor} 星洗卡（待分池）` : UNPOOLED_UPGRADE_LABELS[role],
      purposeDetail: '需先将太阴与非太阴分池勾选，再按材料类别评估稳定产出。',
      expectation: null,
    };
  }
  const stage: SynthesisStage =
    role === 'reroll' ? (pool === 'variant' ? 'variant-reroll' : 'taiyin-reroll') : 'upgrade';
  const purpose = classifyStepPurpose(stage, pool, stars);
  const copy = describeStepPurpose(purpose, stars, preferences);
  return {
    role,
    purposeLabel: copy.label,
    purposeDetail: copy.detail,
    expectation: describeStepExpectation(stage, pool, stars, preferences, 1),
  };
}

/** 计算方案结构优先级（数值越小越应排在游戏清单前面）。@param role 配方角色。@param stars 三槽星级。@param preferences 当前目标偏好。@returns 结构排序权重。 */
export function schemeStructuralRank(
  role: RecipeRole,
  stars: readonly RealmCardStar[],
  preferences: SynthesisPreferences,
): number {
  const topStar = Math.max(...stars);
  if (preferences.strategy === 'six-star') {
    if (role === 'reroll' && topStar === 6) return 10;
    if (role === 'upgrade-6') return topStar >= 5 ? 20 : 25;
    if (role === 'upgrade-5') return 30;
    if (role === 'reroll' && topStar === 5) return 35;
    if (role === 'reroll') return 40;
    if (role === 'upgrade-4') return 50;
    if (role === 'upgrade-3') return 60;
    return 90;
  }
  if (role === 'reroll' && topStar === 6) return 10;
  if (role === 'reroll' && topStar === 5) return 15;
  if (role === 'reroll') return keepsFourStar(preferences) ? 20 : 45;
  if (role === 'upgrade-6') return topStar >= 5 ? 30 : 35;
  if (role === 'upgrade-5') return 40;
  if (role === 'upgrade-4') return 50;
  if (role === 'upgrade-3') return 60;
  return 90;
}

/** 评估旧方案作为补缺改写模板的牺牲层级；返回空值表示唯一高价值备用应保护。@param role 配方角色。@param topStar 最高星级。@param isDuplicate 是否为同池同星重复方案。@param preferences 当前目标偏好。@returns 0（优先改写）/ 1（次选改写）/ null（保护不覆盖）。 */
export function templateSacrificeTier(
  role: RecipeRole,
  topStar: number,
  isDuplicate: boolean,
  preferences: SynthesisPreferences,
): 0 | 1 | null {
  if (isDuplicate || role === 'inefficient') return 0;
  if (role === 'reroll' && topStar === 4 && !keepsFourStar(preferences)) return 1;
  return null;
}

/** 检测游戏内清单从上到下执行时的逆序抢料冲突。@param entries 已完成动作评估的方案条目。@param preferences 当前目标偏好。@returns 冲突列表及按前序索引映射的单条调序提示。 */
export function detectGameSchemeOrderConflicts(
  entries: readonly OrderCheckEntry[],
  preferences: SynthesisPreferences,
): {
  readonly conflicts: readonly GameSchemeOrderConflict[];
  readonly hints: ReadonlyMap<number, string>;
} {
  /** active 仅纳入单池有效且未被建议移除或阻断检查的方案。 */
  const active = entries.filter(
    (entry) =>
      entry.pool !== null &&
      entry.action !== 'remove' &&
      entry.action !== 'review' &&
      entry.role !== 'inefficient',
  );
  const conflicts: GameSchemeOrderConflict[] = [];
  const hints = new Map<number, string>();
  for (let i = 0; i < active.length; i += 1) {
    const earlier = active[i];
    let latestBlocker: { later: OrderCheckEntry; shared: RealmCardStar[] } | null = null;
    for (let j = i + 1; j < active.length; j += 1) {
      const later = active[j];
      if (earlier.pool !== later.pool) continue;
      const shared = sharedStarList(earlier.stars, later.stars);
      if (shared.length === 0) continue;
      if (isPriorityInverted(earlier, later, preferences)) {
        latestBlocker = { later, shared };
      }
    }
    if (!latestBlocker || earlier.pool === null) continue;
    const starText = latestBlocker.shared.map((star) => `${star} 星`).join('、');
    const message = `第 ${earlier.index + 1} 条排在第 ${latestBlocker.later.index + 1} 条之前，可能提前抢占 ${starText}材料；建议移至第 ${latestBlocker.later.index + 1} 条之后。`;
    conflicts.push({
      earlierIndex: earlier.index,
      laterIndex: latestBlocker.later.index,
      pool: earlier.pool,
      sharedStars: latestBlocker.shared,
      message,
    });
    hints.set(earlier.index, message);
  }
  return { conflicts, hints };
}

/** 判断两套同池且共享星级的方案是否存在游戏执行逆序。@param earlier 靠前方案。@param later 靠后方案。@param preferences 当前偏好。@returns 靠前方案优先级严格低于靠后方案时为真。 */
function isPriorityInverted(
  earlier: OrderCheckEntry,
  later: OrderCheckEntry,
  preferences: SynthesisPreferences,
): boolean {
  if (earlier.assignedOrder !== null && later.assignedOrder !== null) {
    return earlier.assignedOrder > later.assignedOrder;
  }
  if (earlier.assignedOrder !== null && later.assignedOrder === null) return false;
  return (
    schemeStructuralRank(earlier.role, earlier.stars, preferences) >
    schemeStructuralRank(later.role, later.stars, preferences)
  );
}

/** 提取两套方案共同占用的星级（去重并降序排列）。@param a 前配方星级。@param b 后配方星级。@returns 共享星级列表。 */
function sharedStarList(a: readonly RealmCardStar[], b: readonly RealmCardStar[]): RealmCardStar[] {
  const setB = new Set(b);
  return [...new Set(a.filter((star) => setB.has(star)))].sort((x, y) => y - x);
}
