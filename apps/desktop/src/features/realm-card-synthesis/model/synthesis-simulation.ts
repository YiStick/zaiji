/** @file 沿推荐顺序穷举可行的结界卡产物，返回逐手回投后的模拟范围。 */
import {
  describeSimulationBounds,
  emptySimulationBounds,
  encloseSimulationBounds,
  mergeSimulationBounds,
} from './simulation-bounds';
import { CARD_TYPE, isKeptSynthesisCard } from './synthesis-card-types';
import {
  nextSimulationMove,
  returnSimulationOutcome,
  simulationOutcomes,
  simulationStateKey,
  spendSimulationMove,
  synthesisSimulationPolicy,
} from './simulation-state';
import type { SimulationState } from './simulation-state';
import type {
  SimulationBranch,
  SimulationOutcome,
  SimulationRecipe,
  SynthesisSimulation,
  SynthesisSimulationRequest,
} from './simulation-types';
import { synthesisLowCount } from './synthesis-policy';
import { keepsFourStar, keptStarFloor } from './synthesis-preferences';

/** 限制单次模拟存储的状态数及递归深度，避免过大库存耗尽浏览器资源。 */
const MAX_SEARCH_STATES = 350_000;
const MAX_SEARCH_DEPTH = 640;
/** 共享无后续配方分支的零值数组；只读使用。 */
const NO_FOLLOW = emptySimulationBounds();

/** 输入与是否需要降级在同一轮计算内固定。 */
type SimulationPolicy = ReturnType<typeof synthesisSimulationPolicy>;
/** 搜索函数返回给定状态起始的理论上下界。 */
type Search = (state: SimulationState) => ArrayLike<number>;

/** 在分支预算内计算真实极值，超限时改用宽范围。@param request 库存与当前计划。@returns 全程及首手条件范围。 */
export function simulateSynthesis(request: SynthesisSimulationRequest): SynthesisSimulation {
  /** policy 固定本轮可选配方。initial 只读取原库存；状态更新时另建库存。 */
  const policy = synthesisSimulationPolicy(request);
  const initial = { stock: request.stock, trialCursor: 0 };
  /** visited 限制尚未合并的分支，cache 按剩余材料归并等价路径。 */
  let visited = 0;
  const cache = new Map<string, Int32Array>();
  const outcomes = new Map<string, readonly SimulationOutcome[]>();
  const searchLimit = new Error('模拟状态数量超限');

  /** 计算当前状态的全部续合极值。@param state 当前材料库存。@param depth 当前递归层数。@returns 按指标存放的极值。 */
  function search(state: SimulationState, depth = 0): Int32Array {
    /** key 仅包含会改变后续合成的库存和进度。 */
    const key = simulationStateKey(state, policy);
    const cached = cache.get(key);
    if (cached) return cached;
    /** move 始终按照偏好重选，而不是机械执行固定表格次数。 */
    const move = nextSimulationMove(state, policy);
    if (!move) return NO_FOLLOW;
    visited += 1;
    if (visited > MAX_SEARCH_STATES || depth >= MAX_SEARCH_DEPTH) throw searchLimit;
    /** 同配方共享已归并的续合产物。 */
    const options = continuationOptions(move.recipe);
    /** spent 为同一手所有产物的公共扣减，bounds 按指标合并相互独立的分支。 */
    const spent = spendSimulationMove(state, move);
    const bounds = emptySimulationBounds();
    for (let index = 0; index < options.length; index += 1) {
      const outcome = options[index];
      /** 达标卡计入收益，其余产物回到对应的材料池。 */
      const result = returnSimulationOutcome(spent, outcome, policy);
      mergeSimulationBounds(
        bounds,
        search(result.state, depth + 1),
        outcome,
        result.kept,
        index === 0,
      );
    }
    cache.set(key, bounds);
    return bounds;
  }

  /** 按续合库存和留用指标合并候选产物。@param recipe 当前配方。@returns 每个独立的续合分支。 */
  function continuationOptions(recipe: SimulationRecipe): readonly SimulationOutcome[] {
    /** key 不含阶段，同池同星级配方的产物及回投规则相同。 */
    const key = `${recipe.pool}:${recipe.stars.join('')}`;
    const cached = outcomes.get(key);
    if (cached) return cached;

    /** returnedStars 记录回到非太阴池的星级。同星未留用卡的库存变化和指标贡献一致。 */
    const returnedStars = new Set<number>();
    const options = simulationOutcomes(recipe).filter(({ star, type }) => {
      if (type === CARD_TYPE.taiyin || isKeptSynthesisCard(type, star, policy.preferences)) {
        return true;
      }
      if (returnedStars.has(star)) return false;
      returnedStars.add(star);
      return true;
    });
    outcomes.set(key, options);
    return options;
  }

  try {
    return summarizeSimulation(initial, policy, search, false);
  } catch (error) {
    if (error !== searchLimit) throw error;
    return estimateSynthesis(request);
  }
}

/** 线程不可用或搜索超限时保留可核算的边界。@param request 库存、偏好与升星选项。@returns 标为保守估算的结果。 */
export function estimateSynthesis(request: SynthesisSimulationRequest): SynthesisSimulation {
  /** initial 和 policy 与精确推算使用同一套配方顺序。 */
  const policy = synthesisSimulationPolicy(request);
  const initial = { stock: request.stock, trialCursor: 0 };

  /** 以剩余材料限制之后可能合成的次数和留用张数。@param state 余料。@returns 对所有可执行路径成立的宽范围。 */
  function enclose(state: SimulationState): Int32Array {
    if (!nextSimulationMove(state, policy)) return NO_FOLLOW;
    /** 计入所有可能参与洗卡的底卡与尚未执行的试升次数，给出安全上界。 */
    const { variant, taiyin } = state.stock;
    const includeFour = keepsFourStar(policy.preferences);
    const baseCount =
      variant[6] + variant[5] + taiyin[6] + taiyin[5] + (includeFour ? variant[4] + taiyin[4] : 0);
    const times = maxRemainingAttempts(state, policy);
    const kept = Math.min(times, baseCount + policy.trials.length - state.trialCursor);
    return encloseSimulationBounds(
      times,
      kept,
      keptStarFloor('taiko', policy.preferences),
      keptStarFloor('fish', policy.preferences),
    );
  }

  return summarizeSimulation(initial, policy, enclose, true);
}

/** 计算所有路径都适用的理想投料次数上限。@param state 余料。@param policy 当前固定的试升安排。@returns 最多可由剩余辅料支持的次数。 */
function maxRemainingAttempts(state: SimulationState, policy: SimulationPolicy): number {
  /** 常规合成扣两张低星，每次试升最多产生一张低星，可忽略两类库存分开造成的损耗。 */
  const trials = policy.trials.length - state.trialCursor;
  const low = synthesisLowCount(state.stock.variant) + synthesisLowCount(state.stock.taiyin);
  return Math.floor((low + trials) / 2) + trials;
}

/** 保留首手每种结果供界面试算。@param initial 原材料。@param policy 本轮合成顺序。@param search 极值或保守边界的求值方法。@param limited 是否经过降级。@returns 整体与首手各分支。 */
function summarizeSimulation(
  initial: SimulationState,
  policy: SimulationPolicy,
  search: Search,
  limited: boolean,
): SynthesisSimulation {
  /** first 与库存推荐第一条配方共用底卡政策。 */
  const first = nextSimulationMove(initial, policy);
  if (!first) return { overall: describeSimulationBounds(NO_FOLLOW), branches: [], limited };
  /** overall 同时合并各首手分支，branches 保存每个选项的独立续合范围。 */
  const overall = emptySimulationBounds();
  const spent = spendSimulationMove(initial, first);
  const branches = simulationOutcomes(first.recipe).map((outcome, index): SimulationBranch => {
    /** result 代表选择某个首手产物后的库存及留用状态。 */
    const result = returnSimulationOutcome(spent, outcome, policy);
    const follow = search(result.state);
    const bounds = emptySimulationBounds();
    mergeSimulationBounds(overall, follow, outcome, result.kept, index === 0);
    mergeSimulationBounds(bounds, follow, outcome, result.kept, true);
    return {
      outcome,
      next: nextSimulationMove(result.state, policy)?.recipe ?? null,
      bounds: describeSimulationBounds(bounds),
    };
  });
  return { overall: describeSimulationBounds(overall), branches, limited };
}
