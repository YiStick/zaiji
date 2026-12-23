/** @file 执行多数量与多 6 星两套积极升星材料扣减算法，覆盖全四档跨星与同星升星。 */
import type { RealmCardStar, StarCounts, SynthesisMaterialPool } from './synthesis-inventory';
import { LOW_PAIRS, SYNTHESIS_POOLS, synthesisBaseOrder } from './synthesis-policy';
import type { SynthesisPreferences } from './synthesis-preferences';
import type { SynthesisRecipe, SynthesisStage } from './synthesis-purpose';
import {
  canAffordAnyRecipe,
  canAffordRecipe,
  deductRecipe,
  maxRecipeTimes,
  UPGRADE_TIER_3,
  UPGRADE_TIER_4,
  UPGRADE_TIER_5,
  UPGRADE_TIER_6,
  UPGRADE_TIER_6_FIVE_LED,
} from './synthesis-upgrade-catalog';

/** 扣减阶段产生的原始步骤记录，待上层补全槽位与预期说明。 */
export interface RawSynthesisStep {
  /** 配方大类。 */
  readonly stage: SynthesisStage;
  /** 材料所属池。 */
  readonly pool: SynthesisMaterialPool;
  /** 三槽星级。 */
  readonly stars: SynthesisRecipe;
  /** 本批建议执行次数。 */
  readonly times: number;
  /** 原库存就本配方可支持的理论最大次数。 */
  readonly maxTimes: number;
}

/** 试升星建议先合一手，按实际产物再决定后续洗卡或续升。 */
const TRIAL_TIMES = 1;
/** 四星三同星直冲 6 星配方。 */
const FOUR_STAR_TRIPLE: SynthesisRecipe = [4, 4, 4];

/** 多数量策略：保张数洗 6→5(→4) → 两池独立按冲 6 / 冲 5 / 升 4 / 升 3 积极排单。@param materials 两池余额。@param steps 原始步骤输出。@param preferences 当前偏好。@returns 无返回值。 */
export function allocateQuantityStrategy(
  materials: Record<SynthesisMaterialPool, StarCounts>,
  steps: RawSynthesisStep[],
  preferences: SynthesisPreferences,
): void {
  for (const { pool, star } of synthesisBaseOrder(preferences)) {
    const stage: SynthesisStage = pool === 'variant' ? 'variant-reroll' : 'taiyin-reroll';
    allocatePairs(materials[pool], steps, pool, stage, star);
  }
  allocateTierSixUpgrades(materials, steps);
  allocateTierUpgrades(materials, steps, UPGRADE_TIER_5);
  allocateTierUpgrades(materials, steps, UPGRADE_TIER_4);
  allocateTierUpgrades(materials, steps, UPGRADE_TIER_3);
}

/** 多 6 星策略：洗 6 星 → 积极冲 6 梯队 → 积极冲 5 梯队 → 消化无法冲 6 的零散 5 星 → 升 4 / 升 3 梯队。@param materials 两池余额。@param steps 原始步骤输出。@param preferences 当前偏好。@returns 无返回值。 */
export function allocateSixStarStrategy(
  materials: Record<SynthesisMaterialPool, StarCounts>,
  steps: RawSynthesisStep[],
  preferences: SynthesisPreferences,
): void {
  for (const { pool, star } of synthesisBaseOrder(preferences)) {
    const stage: SynthesisStage = pool === 'variant' ? 'variant-reroll' : 'taiyin-reroll';
    allocatePairs(materials[pool], steps, pool, stage, star);
  }
  allocateTierSixUpgrades(materials, steps);
  allocateTierUpgrades(materials, steps, UPGRADE_TIER_5);
  for (const pool of SYNTHESIS_POOLS) {
    /** 仅对已无法再凑出任意冲 6 配方的零散 5 星，用低星洗卡消化。 */
    const stock = materials[pool];
    if (stock[5] > 0 && !canAffordAnyRecipe(stock, UPGRADE_TIER_6)) {
      const stage: SynthesisStage = pool === 'variant' ? 'variant-reroll' : 'taiyin-reroll';
      allocatePairs(stock, steps, pool, stage, 5);
    }
  }
  allocateTierUpgrades(materials, steps, UPGRADE_TIER_4);
  allocateTierUpgrades(materials, steps, UPGRADE_TIER_3);
}

/** 为两池安排冲 6 星梯队：先选最省 5 星的 5 星主星配方，再补充 4+4+4 直冲。@param materials 两池余额。@param steps 原始步骤输出。@returns 无返回值。 */
function allocateTierSixUpgrades(
  materials: Record<SynthesisMaterialPool, StarCounts>,
  steps: RawSynthesisStep[],
): void {
  for (const pool of SYNTHESIS_POOLS) {
    const stock = materials[pool];
    allocateFirstUpgrade(stock, steps, pool, UPGRADE_TIER_6_FIVE_LED);
    if (canAffordRecipe(stock, FOUR_STAR_TRIPLE)) {
      allocateRecipe(stock, steps, pool, 'upgrade', FOUR_STAR_TRIPLE, TRIAL_TIMES);
    }
  }
}

/** 为两池按省高星顺序各挑一条当前档位的最优升星配方试升 1 次。@param materials 两池余额。@param steps 原始步骤输出。@param recipes 档位配方表。@returns 无返回值。 */
function allocateTierUpgrades(
  materials: Record<SynthesisMaterialPool, StarCounts>,
  steps: RawSynthesisStep[],
  recipes: readonly SynthesisRecipe[],
): void {
  for (const pool of SYNTHESIS_POOLS) {
    allocateFirstUpgrade(materials[pool], steps, pool, recipes);
  }
}

/** 从指定配方序中挑出第一条库存支持的配方并试升 1 次。@param stock 单池余额。@param steps 原始步骤输出。@param pool 材料池。@param recipes 候选配方序。@returns 是否安排成功。 */
function allocateFirstUpgrade(
  stock: StarCounts,
  steps: RawSynthesisStep[],
  pool: SynthesisMaterialPool,
  recipes: readonly SynthesisRecipe[],
): boolean {
  const match = recipes.find((recipe) => canAffordRecipe(stock, recipe));
  return match ? allocateRecipe(stock, steps, pool, 'upgrade', match, TRIAL_TIMES) > 0 : false;
}

/** 为一个星级的底卡按保三星低星序配对。@param stock 待扣减库存。@param steps 输出列表。@param pool 同类材料池。@param stage 配方大类。@param base 底卡星级。@param maxTotal 最多分配次数。@returns 本底卡累计安排次数。 */
function allocatePairs(
  stock: StarCounts,
  steps: RawSynthesisStep[],
  pool: SynthesisMaterialPool,
  stage: SynthesisStage,
  base: RealmCardStar,
  maxTotal = Number.POSITIVE_INFINITY,
): number {
  let allocated = 0;
  for (const [first, second] of LOW_PAIRS) {
    const budget = Math.min(stock[base], maxTotal - allocated);
    if (budget <= 0) break;
    allocated += allocateRecipe(stock, steps, pool, stage, [base, first, second], budget);
  }
  return allocated;
}

/** 计算配方库存上限并扣除建议次数。@param stock 可用库存。@param steps 输出列表。@param pool 同类材料池。@param stage 配方大类。@param stars 三槽星级。@param limit 业务建议上限。@returns 实际安排次数。 */
function allocateRecipe(
  stock: StarCounts,
  steps: RawSynthesisStep[],
  pool: SynthesisMaterialPool,
  stage: SynthesisStage,
  stars: SynthesisRecipe,
  limit = Number.POSITIVE_INFINITY,
): number {
  if (limit < 1) return 0;
  const maxTimes = maxRecipeTimes(stock, stars);
  const times = Math.min(maxTimes, limit);
  if (times < 1) return 0;
  deductRecipe(stock, stars, times);
  steps.push({ stage, pool, stars, times, maxTimes });
  return times;
}
