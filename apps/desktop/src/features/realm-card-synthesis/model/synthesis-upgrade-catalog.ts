/** @file 结界卡合成星级公式、四档升星配方目录、库存扣减与配方语义分类的单一真源。 */
import type { RealmCardStar, StarCounts } from './synthesis-inventory';
import type { SynthesisRecipe, SynthesisStage } from './synthesis-purpose';
import type { SynthesisSlotRole } from './synthesis-step-slots';

/** 单步产物的星级闭区间（下限由最高星保底，上限由平均星级取整 + 2 封顶六星）。 */
export type StarRange = readonly [min: RealmCardStar, max: RealmCardStar];

/** 任意三槽配方的语义角色：洗卡、分档升星或低效白烧。 */
export type RecipeRole =
  'reroll' | 'upgrade-6' | 'upgrade-5' | 'upgrade-4' | 'upgrade-3' | 'inefficient';

/** 冲 6 星（Tier 6）由省 5 星到同星的 5 星主星配方序。 */
export const UPGRADE_TIER_6_FIVE_LED: readonly SynthesisRecipe[] = [
  [5, 4, 3],
  [5, 4, 4],
  [5, 5, 3],
  [5, 5, 4],
  [5, 5, 5],
];

/** 冲 6 星（Tier 6）全配方序，含四星三同星直冲。 */
export const UPGRADE_TIER_6: readonly SynthesisRecipe[] = [...UPGRADE_TIER_6_FIVE_LED, [4, 4, 4]];

/** 冲 5 星（Tier 5）造 5 星底卡配方序，优先省 4 星。 */
export const UPGRADE_TIER_5: readonly SynthesisRecipe[] = [
  [4, 3, 2],
  [4, 3, 3],
  [4, 4, 2],
  [4, 4, 3],
];

/** 升 4 星（Tier 4）造 4 星底卡配方序，优先省 3 星并含 3+3+3 与 2+2+2。 */
export const UPGRADE_TIER_4: readonly SynthesisRecipe[] = [
  [3, 2, 1],
  [3, 2, 2],
  [3, 3, 1],
  [3, 3, 2],
  [3, 3, 3],
  [2, 2, 2],
];

/** 升 3 星（Tier 3）低星胚胎蓄水配方序，优先省 2 星。 */
export const UPGRADE_TIER_3: readonly SynthesisRecipe[] = [
  [2, 1, 1],
  [2, 2, 1],
  [1, 1, 1],
];

/** 按统一星级公式计算三槽产物星级闭区间。@param stars 三个槽位的星级。@returns 最低与最高产出星级。 */
export function calculateOutcomeStarRange(stars: readonly RealmCardStar[]): StarRange {
  /** floor 为确定规则（不降星），ceiling 为平均星级取整 + 2 且封顶 6 星。 */
  const floor = Math.max(...stars) as RealmCardStar;
  const sum = stars.reduce((total, star) => total + star, 0);
  const ceiling = Math.min(6, Math.max(floor, Math.floor(sum / 3) + 2)) as RealmCardStar;
  return [floor, ceiling];
}

/** 判断配方是否为三张同星。@param stars 三槽星级。@returns 三槽星级全部相等时为真。 */
export function isSameStarRecipe(stars: readonly RealmCardStar[]): boolean {
  return stars.length === 3 && stars[0] === stars[1] && stars[1] === stars[2];
}

/** 将任意三槽星级归类为洗卡、有效升星档位或低效白烧。@param stars 三个槽位的星级。@returns 配方语义角色。 */
export function classifyRecipeRole(stars: readonly RealmCardStar[]): RecipeRole {
  const [floor, ceiling] = calculateOutcomeStarRange(stars);
  if (ceiling > floor) {
    if (ceiling === 6) return 'upgrade-6';
    if (ceiling === 5) return 'upgrade-5';
    if (ceiling === 4) return 'upgrade-4';
    return 'upgrade-3';
  }
  /** 无法升星时，只有一高（4–6 星）两低（1–3 星）属于标准洗卡，其余均属低效白烧。 */
  const lowMaterials = stars.filter((star) => star < 4).length;
  if (floor >= 4 && lowMaterials === 2) return 'reroll';
  return 'inefficient';
}

/** 计算单池库存对任意同星或跨星配方的理论最大可执行次数。@param counts 同池星级余额。@param stars 三槽星级。@returns 理论上限次数。 */
export function maxRecipeTimes(
  counts: Readonly<StarCounts>,
  stars: readonly RealmCardStar[],
): number {
  /** needed 合并同星槽位计数，避免同一张卡被重复计算。 */
  const needed = new Map<RealmCardStar, number>();
  for (const star of stars) needed.set(star, (needed.get(star) ?? 0) + 1);
  let limit = Number.POSITIVE_INFINITY;
  for (const [star, count] of needed) {
    limit = Math.min(limit, Math.floor(counts[star] / count));
  }
  return Number.isFinite(limit) ? limit : 0;
}

/** 判断单池库存是否足够执行至少一次指定配方。@param counts 同池星级余额。@param stars 三槽星级。@returns 满足至少 1 次时为真。 */
export function canAffordRecipe(
  counts: Readonly<StarCounts>,
  stars: readonly RealmCardStar[],
): boolean {
  return maxRecipeTimes(counts, stars) >= 1;
}

/** 判断单池库存是否满足某升星档位中的任意配方。@param counts 同池星级余额。@param recipes 档位配方列表。@returns 至少匹配一条时为真。 */
export function canAffordAnyRecipe(
  counts: Readonly<StarCounts>,
  recipes: readonly SynthesisRecipe[],
): boolean {
  return recipes.some((recipe) => canAffordRecipe(counts, recipe));
}

/** 从单池余额中扣减指定次数的配方材料。@param counts 待扣减的星级余额。@param stars 三槽星级。@param times 扣减次数，默认 1。@returns 无返回值。 */
export function deductRecipe(counts: StarCounts, stars: readonly RealmCardStar[], times = 1): void {
  for (const star of stars) counts[star] -= times;
}

/** 按槽位星级与阶段推导三槽角色，兼容游戏原方案任意槽位顺序。@param stars 三个槽位的星级。@param stage 可选配方大类。@returns 三个槽位各自的角色。 */
export function inferRecipeSlotRoles(
  stars: readonly RealmCardStar[],
  stage?: SynthesisStage,
): readonly [SynthesisSlotRole, SynthesisSlotRole, SynthesisSlotRole] {
  const role = classifyRecipeRole(stars);
  const isUpgrade = stage === 'upgrade' || (!stage && role.startsWith('upgrade-'));
  if (isUpgrade) return ['upgrade', 'upgrade', 'upgrade'];
  /** 洗卡或低效非同星配方，把首个最高星槽位标为底卡，其余标为辅料。 */
  if (isSameStarRecipe(stars)) return ['fodder', 'fodder', 'fodder'];
  const topStar = Math.max(...stars);
  const baseIndex = stars.indexOf(topStar as RealmCardStar);
  return [
    baseIndex === 0 ? 'base' : 'fodder',
    baseIndex === 1 ? 'base' : 'fodder',
    baseIndex === 2 ? 'base' : 'fodder',
  ];
}
