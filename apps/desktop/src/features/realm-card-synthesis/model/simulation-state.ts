/** @file 按两级偏好与完整跨星升星目录逐手选配方，更新投入材料和回投产物。 */
import { recipeStarKey } from './game-synthesis-recipe';
import type {
  SimulationOutcome,
  SimulationRecipe,
  SynthesisSimulationRequest,
} from './simulation-types';
import { CARD_TYPE, isKeptSynthesisCard } from './synthesis-card-types';
import { calculateOutcomeStarRange } from './synthesis-expectation';
import type { StarCounts } from './synthesis-inventory';
import {
  LOW_PAIRS,
  SYNTHESIS_POOLS,
  synthesisBaseOrder,
  synthesisLowCount,
} from './synthesis-policy';
import type { SynthesisMaterialStock } from './synthesis-policy';
import { canAffordAnyRecipe, canAffordRecipe, UPGRADE_TIER_6 } from './synthesis-upgrade-catalog';

/** 模拟中的两类库存和一次性试升进度。 */
export interface SimulationState {
  /** 当前可投入的两类材料，已留用产物不会返回。 */
  readonly stock: SynthesisMaterialStock;
  /** 已走过的一次性试升配方数。 */
  readonly trialCursor: number;
}

/** 一手实际可执行的配方及其试升进度。 */
export interface SimulationMove {
  /** 要扣取的材料及星级。 */
  readonly recipe: SimulationRecipe;
  /** 执行后推进的试升位置，洗卡时保持原位。 */
  readonly trialCursor: number;
}

/** 标记没有常规洗卡后可额外尝试的四星太阴配方。 */
const OPTIONAL_TRIAL = { stage: 'upgrade', pool: 'taiyin', stars: [4, 4, 4] } as const;
const OPTIONAL_TRIAL_KEY = recipeStarKey(OPTIONAL_TRIAL.stars);

/** 额外试升是否有原库存支持。@param stock 当前可用材料。@param steps 首批方案。@returns 有足够四星太阴且已有排单未安排这手时为真。 */
export function canAddSynthesisTrial(
  stock: SynthesisMaterialStock,
  steps: readonly SimulationRecipe[],
): boolean {
  return (
    canAffordRecipe(stock.taiyin, OPTIONAL_TRIAL.stars) &&
    !steps.some(
      ({ stage, pool, stars }) =>
        stage === 'upgrade' && pool === 'taiyin' && recipeStarKey(stars) === OPTIONAL_TRIAL_KEY,
    )
  );
}

/** 建立模拟的库存规则。@param request 原库存、计划及试升选项。@returns 固定的底卡和试升顺序。 */
export function synthesisSimulationPolicy({ stock, plan, tryUpgrade }: SynthesisSimulationRequest) {
  /** bases 复用库存排单的主底卡顺序，trials 按跨星与同星升星步骤顺序各最多试一手。 */
  const bases = synthesisBaseOrder(plan.preferences);
  const trials: SimulationRecipe[] = plan.steps
    .filter(({ stage }) => stage === 'upgrade')
    .map(({ stage, pool, stars }) => ({ stage, pool, stars }));
  if (tryUpgrade && canAddSynthesisTrial(stock, plan.steps)) trials.push(OPTIONAL_TRIAL);
  return { bases, trials, preferences: plan.preferences };
}

/** 根据同一批原库存制定之后各手的顺序。 */
type SimulationPolicy = ReturnType<typeof synthesisSimulationPolicy>;

/** 确定现有材料可做的下一手。@param state 当前库存。@param policy 固定的配方顺序。@returns 按偏好可执行的一手或终点。 */
export function nextSimulationMove(
  state: SimulationState,
  policy: SimulationPolicy,
): SimulationMove | null {
  for (const { pool, star } of policy.bases) {
    /** counts 只匹配同池材料，优先给最高优先级的底卡。 */
    const counts = state.stock[pool];
    if (!counts[star]) continue;
    const pair = findLowPair(counts);
    if (pair) {
      return {
        recipe: {
          pool,
          stars: [star, ...pair],
          stage: pool === 'taiyin' ? 'taiyin-reroll' : 'variant-reroll',
        },
        trialCursor: state.trialCursor,
      };
    }
  }
  for (let index = state.trialCursor; index < policy.trials.length; index += 1) {
    /** 按完整三槽计数校验任意同星或跨星试升配方，杜绝同星假设越界。 */
    const recipe = policy.trials[index];
    if (canAffordRecipe(state.stock[recipe.pool], recipe.stars)) {
      return { recipe, trialCursor: index + 1 };
    }
  }
  if (policy.preferences.strategy === 'six-star') {
    /** 多 6 星模式在 6 星和升星试探后，对已无法凑出任意冲 6 配方的零散五星用低星洗卡。 */
    for (const pool of SYNTHESIS_POOLS) {
      const counts = state.stock[pool];
      if (counts[5] <= 0 || canAffordAnyRecipe(counts, UPGRADE_TIER_6)) continue;
      const pair = findLowPair(counts);
      if (pair) {
        return {
          recipe: {
            pool,
            stars: [5, ...pair],
            stage: pool === 'taiyin' ? 'taiyin-reroll' : 'variant-reroll',
          },
          trialCursor: state.trialCursor,
        };
      }
    }
  }
  return null;
}

/** 按保三星低星配对序寻找第一对可用辅料。@param counts 同池库存。@returns 可用的一对低星或空。 */
function findLowPair(counts: Readonly<StarCounts>) {
  return LOW_PAIRS.find(([first, second]) =>
    first === second ? counts[first] >= 2 : counts[first] > 0 && counts[second] > 0,
  );
}

/** 一手扣除三张材料。@param state 处理前的库存。@param move 已确认可做的配方。@returns 投料后的独立状态。 */
export function spendSimulationMove(state: SimulationState, move: SimulationMove): SimulationState {
  const { pool, stars } = move.recipe;
  const counts = { ...state.stock[pool] };
  for (const star of stars) counts[star] -= 1;
  return { stock: { ...state.stock, [pool]: counts }, trialCursor: move.trialCursor };
}

/** 计算一手可能的产物。@param recipe 当前模型中的同类配方。@returns 按星级由高到低列出可能的产物分支。 */
export function simulationOutcomes({
  pool,
  stars,
}: SimulationRecipe): readonly SimulationOutcome[] {
  /** 与排单共用统一星级区间函数，保证模拟与步骤预期完全一致。 */
  const [floor, ceiling] = calculateOutcomeStarRange(stars);
  const types: SimulationOutcome['type'][] = [CARD_TYPE.taiko, CARD_TYPE.fish, CARD_TYPE.umbrella];
  if (pool === 'taiyin') types.push(CARD_TYPE.taiyin);
  const results: SimulationOutcome[] = [];
  for (let star = ceiling; star >= floor; star -= 1) {
    for (const type of types) results.push({ star: star as SimulationOutcome['star'], type });
  }
  return results;
}

/** 归入当前合成的产物。@param spent 扣除三张后的库存。@param outcome 一种产物。@param policy 当前留用规则。@returns 回投后的库存和留用结果。 */
export function returnSimulationOutcome(
  spent: SimulationState,
  outcome: SimulationOutcome,
  policy: SimulationPolicy,
) {
  const kept = isKeptSynthesisCard(outcome.type, outcome.star, policy.preferences);
  if (kept) return { state: spent, kept };
  /** pool 按新产物的类型归类，允许太阴合出非太阴后跨池续合。 */
  const pool = outcome.type === CARD_TYPE.taiyin ? 'taiyin' : 'variant';
  const counts = { ...spent.stock[pool], [outcome.star]: spent.stock[pool][outcome.star] + 1 };
  return { state: { ...spent, stock: { ...spent.stock, [pool]: counts } }, kept };
}

/** 计算单池库存状态键（保留 4 星参与跨星冲 6 的区分度，避免剪枝碰撞）。@param counts 单池余额。@param trialsLeft 剩余试升次数。@returns 状态键片段。 */
function formatPoolKey(counts: Readonly<StarCounts>, trialsLeft: number): string {
  const cap = Math.max(3, Math.floor(synthesisLowCount(counts) / 2) + 4 * trialsLeft);
  const four = counts[4] < cap ? counts[4] : cap;
  const five = counts[5] < cap ? counts[5] : cap;
  const six = counts[6] < cap ? counts[6] : cap;
  return `${counts[1]},${counts[2]},${counts[3]},${four},${five},${six}`;
}

/** 合并只在多余底卡上不同的搜索状态。@param state 当前材料。@param policy 仍可能执行的配方。@returns 确定后续行动和数值的状态键。 */
export function simulationStateKey(state: SimulationState, policy: SimulationPolicy): string {
  const trialsLeft = policy.trials.length - state.trialCursor;
  return `${state.trialCursor}:${formatPoolKey(state.stock.variant, trialsLeft)}:${formatPoolKey(state.stock.taiyin, trialsLeft)}`;
}
