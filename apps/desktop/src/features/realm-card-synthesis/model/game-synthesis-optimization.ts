/** @file 把库存排单逐步对照导入的游戏方案，给出沿用、修改、新建、精简与调序建议。 */
import { describeGameScheme } from './game-synthesis-advice';
import type { GameSchemeAdvice, GameStepAdvice, IndexedGameScheme } from './game-synthesis-advice';
import { auditGameSynthesisScheme } from './game-synthesis-audit';
import type { GameSynthesisScheme } from './game-synthesis-code';
import { detectGameSchemeOrderConflicts, templateSacrificeTier } from './game-synthesis-order';
import type { GameSchemeOrderConflict, OrderCheckEntry } from './game-synthesis-order';
import {
  coversBatchMaterials,
  recipeStarKey,
  recommendGameSynthesisSlots,
} from './game-synthesis-recipe';
import type { SynthesisStock } from './synthesis-inventory';
import type { SynthesisPlan } from './synthesis-plan';
import type { SynthesisRecipe } from './synthesis-purpose';
import { classifyRecipeRole } from './synthesis-upgrade-catalog';

export type { GameSchemeAction, GameSchemeAdvice, GameStepAdvice } from './game-synthesis-advice';
export type { GameSchemeOrderConflict, GameSchemeSummary } from './game-synthesis-order';
export { describeGameSchemeSummary } from './game-synthesis-order';

/** 同一份方案优化结果供两个页面使用，包含方案处置、推荐步骤及逆序抢料冲突。 */
export interface GameSynthesisOptimization {
  /** 保持游戏原始顺序。 */
  readonly schemes: readonly GameSchemeAdvice[];
  /** 保持首批库存推荐顺序。 */
  readonly steps: readonly GameStepAdvice[];
  /** 游戏内自上而下执行时的逆序抢料冲突清单（空数组表示顺序安全）。 */
  readonly orderConflicts: readonly GameSchemeOrderConflict[];
}

/** 生成首批操作建议。@param schemes 游戏原方案。@param stock 当前角色库存。@param plan 本批排单。@returns 原方案处置建议、推荐步骤映射与调序冲突。 */
export function optimizeGameSynthesis(
  schemes: readonly GameSynthesisScheme[],
  stock: SynthesisStock,
  plan: SynthesisPlan,
): GameSynthesisOptimization {
  const { preferences } = plan;
  /** seenKey 记录同池同星首个无风险方案位置，用于识别重复方案。 */
  const seenKey = new Map<string, number>();
  const originals = schemes.map((scheme, index): IndexedGameScheme => {
    const stars = scheme.slots.map((slot) => slot.star);
    const audit = auditGameSynthesisScheme(scheme, stock, preferences);
    const recipe = recipeStarKey(stars);
    const key = audit.pool ? `${audit.pool}:${recipe}` : null;
    const duplicateOfIndex = key && seenKey.has(key) ? (seenKey.get(key) ?? null) : null;
    if (key && !seenKey.has(key) && audit.issues.length === 0) seenKey.set(key, index);
    return {
      index,
      scheme,
      audit,
      recipe,
      topStar: Math.max(...stars),
      sumStars: stars.reduce((sum, star) => sum + star, 0),
      lowMaterials: stars.filter((star) => star < 4).length,
      sameStar: stars[0] === stars[1] && stars[1] === stars[2],
      role: classifyRecipeRole(stars),
      duplicateOfIndex,
    };
  });

  /** assigned 使同一条老方案最多用于一个步骤。 */
  const assigned = new Map<number, GameStepAdvice>();
  const steps = plan.steps.map((step, index): GameStepAdvice => {
    const recipe = recipeStarKey(step.stars);
    const matching = originals.filter(
      (source) =>
        source.audit.pool === step.pool && source.recipe === recipe && !assigned.has(source.index),
    );
    const ready = matching.find(
      (source) =>
        source.audit.issues.length === 0 &&
        coversBatchMaterials(
          source.scheme.slots,
          recommendGameSynthesisSlots(step, source.scheme, preferences),
          stock,
        ),
    );
    const source = ready ?? matching[0];
    const advice: GameStepAdvice = {
      order: index + 1,
      step,
      sourceIndex: source?.index ?? null,
      targetSlots: ready
        ? null
        : recommendGameSynthesisSlots(step, source?.scheme ?? null, preferences),
      originallyMissing: !source,
    };
    if (source) assigned.set(source.index, advice);
    return advice;
  });

  /** 仅优先复用重复方案或与当前策略冲突的冗余模板补缺，保护唯一高价值备用方案不被破坏。 */
  const matchedPoolRecipes = new Set(
    steps.map(({ step }) => `${step.pool}:${recipeStarKey(step.stars)}`),
  );
  const changes = steps
    .filter((advice) => advice.originallyMissing)
    .flatMap((advice) =>
      originals
        .filter(
          (source) =>
            source.audit.pool === advice.step.pool &&
            !assigned.has(source.index) &&
            source.audit.issues.length === 0,
        )
        .flatMap((source) => {
          const isDuplicate =
            source.duplicateOfIndex != null ||
            matchedPoolRecipes.has(`${source.audit.pool}:${source.recipe}`);
          const tier = templateSacrificeTier(
            source.role ?? 'inefficient',
            source.topStar,
            isDuplicate,
            preferences,
          );
          if (tier === null) return [];
          const targetSlots = recommendGameSynthesisSlots(advice.step, source.scheme, preferences);
          const cost = targetSlots.filter(
            (slot, idx) => slot.star !== source.scheme.slots[idx].star,
          ).length;
          return [{ advice, source, targetSlots, tier, cost }];
        }),
    )
    .sort(
      (a, b) =>
        a.tier - b.tier ||
        a.cost - b.cost ||
        a.source.topStar - b.source.topStar ||
        a.advice.order - b.advice.order ||
        a.source.index - b.source.index,
    );

  for (const { advice, source, targetSlots } of changes) {
    if (assigned.has(source.index) || steps[advice.order - 1].sourceIndex !== null) continue;
    const replacement = { ...advice, sourceIndex: source.index, targetSlots };
    steps[advice.order - 1] = replacement;
    assigned.set(source.index, replacement);
  }

  /** 先生成基础处置动作，再针对有效保留/备用方案检测逆序抢料冲突并回填调序提示。 */
  const preliminary = originals.map((source) =>
    describeGameScheme(source, assigned.get(source.index), steps, plan),
  );
  const orderEntries: OrderCheckEntry[] = originals.map((source, index) => {
    /** 若原方案被建议修改星级，按修改后的目标星级检查游戏内执行抢料顺序。 */
    const stepAdvice = assigned.get(source.index);
    const effectiveSlots = stepAdvice?.targetSlots ?? source.scheme.slots;
    const effectiveStars: SynthesisRecipe = [
      effectiveSlots[0].star,
      effectiveSlots[1].star,
      effectiveSlots[2].star,
    ];
    return {
      index: source.index,
      pool: stepAdvice ? stepAdvice.step.pool : source.audit.pool,
      stars: effectiveStars,
      role: classifyRecipeRole(effectiveStars),
      action: preliminary[index].action,
      assignedOrder: stepAdvice?.order ?? null,
    };
  });
  const { conflicts, hints } = detectGameSchemeOrderConflicts(orderEntries, preferences);
  const schemeAdvice = preliminary.map((entry, index) => ({
    ...entry,
    orderHint: hints.get(index) ?? null,
  }));

  return {
    schemes: schemeAdvice,
    steps,
    orderConflicts: conflicts,
  };
}
