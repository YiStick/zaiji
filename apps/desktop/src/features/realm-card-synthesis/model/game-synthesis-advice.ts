/** @file 为已导入的游戏合成方案生成保留、修改、备用或精简原因说明，保护合理升星备用方案。 */
import type { GameSynthesisAudit } from './game-synthesis-audit';
import type { GameSynthesisScheme } from './game-synthesis-code';
import { describeGameSchemeSummary } from './game-synthesis-order';
import type { GameSchemeSummary } from './game-synthesis-order';
import { recipeStarKey } from './game-synthesis-recipe';
import type { SynthesisPlan, SynthesisStep } from './synthesis-plan';
import { keepsFourStar } from './synthesis-preferences';
import { classifyRecipeRole } from './synthesis-upgrade-catalog';
import type { RecipeRole } from './synthesis-upgrade-catalog';

/** 建议只针对库存首批，唯一且无风险的合法配方保留作备用而非删除。 */
export type GameSchemeAction = 'keep' | 'edit' | 'remove' | 'review' | 'standby';

/** 排单中的一步及其在游戏内可用的方案。 */
export interface GameStepAdvice {
  /** 库存推荐的执行序号，从 1 开始。 */
  readonly order: number;
  /** 按原库存扣减后的执行次数和配方。 */
  readonly step: SynthesisStep;
  /** 可沿用或可修改的原方案索引，无可复用方案时为空。 */
  readonly sourceIndex: number | null;
  /** 要调整或新建的完整槽位，原方案可直接沿用时为空。 */
  readonly targetSlots: GameSynthesisScheme['slots'] | null;
  /** 原清单缺少同类别、同星级配方；修改旧方案后也可以补齐。 */
  readonly originallyMissing: boolean;
}

/** 一条导入方案对应的操作建议、配方摘要与调序提示。 */
export interface GameSchemeAdvice {
  /** 当前这批建议采取的操作。 */
  readonly action: GameSchemeAction;
  /** 单独查看原方案时仍展示实际勾选下的结果。 */
  readonly audit: GameSynthesisAudit;
  /** 操作的具体理由，以及对应的执行步骤（如有）。 */
  readonly reason: string;
  readonly assigned: GameStepAdvice | null;
  /** 原方案的用途分类与确定性产物预期。 */
  readonly summary: GameSchemeSummary;
  /** 若该方案排在更高优先级方案前会导致抢料，给出调序提示；无冲突为空。 */
  readonly orderHint: string | null;
}

/** 缓存原方案的比较信息，索引使用导入顺序。 */
export interface IndexedGameScheme {
  /** 原方案索引、内容及安全性审计结果。 */
  readonly index: number;
  readonly scheme: GameSynthesisScheme;
  readonly audit: GameSynthesisAudit;
  /** 星级标识、最高星级、星级合计、低星槽数、是否三同星及配方语义角色。 */
  readonly recipe: string;
  readonly topStar: number;
  readonly sumStars: number;
  readonly lowMaterials: number;
  readonly sameStar: boolean;
  readonly role?: RecipeRole;
  /** 是否与清单中更早出现的同池同星方案重复。 */
  readonly duplicateOfIndex?: number | null;
}

/** 为各类合法升星备用方案生成清晰适用场景说明。@param role 升星档位角色。@param summary 配方摘要。@returns 备用理由文案。 */
function describeUpgradeStandbyReason(role: RecipeRole, summary: GameSchemeSummary): string {
  switch (role) {
    case 'upgrade-6':
      return `保留这条「${summary.purposeLabel}」方案，后续凑齐对应 4–5 星材料时可直接冲 6 星。`;
    case 'upgrade-5':
      return `保留这条「${summary.purposeLabel}」方案，后续需要造 5 星底卡时可直接启用。`;
    case 'upgrade-4':
      return `保留这条「${summary.purposeLabel}」方案，缺少高星底卡时用于升 4 星蓄水。`;
    case 'upgrade-3':
      return `保留这条「${summary.purposeLabel}」方案，低星富余时用于造 3 星升星胚胎。`;
    default:
      return '本批暂未轮到这套配方，保留作后续库存变化时的备选。';
  }
}

/** 说明每条原游戏方案的处置建议。@param source 原方案索引信息。@param assigned 分配到的推荐步骤。@param steps 最终本批步骤。@param plan 当前两级目标和排单余量。@param orderHint 可选的逆序抢料调序提示。@returns 操作建议、理由、配方摘要与调序提示。 */
export function describeGameScheme(
  source: IndexedGameScheme,
  assigned: GameStepAdvice | undefined,
  steps: readonly GameStepAdvice[],
  plan: SynthesisPlan,
  orderHint: string | null = null,
): GameSchemeAdvice {
  /** summary 与 role 始终基于原方案三槽推导，确保展示与决策一致。 */
  const { audit } = source;
  const stars = source.scheme.slots.map((slot) => slot.star);
  const role = source.role ?? classifyRecipeRole(stars);
  const summary = describeGameSchemeSummary(source.scheme, audit.pool, plan.preferences);
  if (assigned) {
    const action: GameSchemeAction = assigned.targetSlots ? 'edit' : 'keep';
    let reason = `用于库存推荐第 ${assigned.order} 步，按当前库存可排 ${assigned.step.times} 次。`;
    if (action === 'edit') {
      reason = assigned.originallyMissing
        ? `改用这条补齐缺少的配方，${reason}`
        : `沿用原星级并调整勾选，${reason}`;
    }
    return { action, audit, assigned, reason, summary, orderHint };
  }
  if (audit.issues.length > 0) {
    return {
      action: 'review',
      audit,
      assigned: null,
      reason: '按下方提示核对勾选或星级组合后再使用。',
      summary,
      orderHint: null,
    };
  }
  /** duplicate 涵盖被已排步骤覆盖或与前面同池同星方案重复的条目，仅这类才建议精简移除。 */
  const samePoolSteps = steps.filter(({ step }) => step.pool === audit.pool);
  const equivalent = samePoolSteps.find(({ step }) => recipeStarKey(step.stars) === source.recipe);
  if (equivalent && equivalent.sourceIndex !== null) {
    return {
      action: 'remove',
      audit,
      assigned: null,
      reason: `同类同星的配方已由第 ${equivalent.sourceIndex + 1} 条覆盖，可从清单精简移除。`,
      summary,
      orderHint: null,
    };
  }
  if (source.duplicateOfIndex != null) {
    return {
      action: 'remove',
      audit,
      assigned: null,
      reason: `与第 ${source.duplicateOfIndex + 1} 条属于同类同星重复方案，可从清单精简移除。`,
      summary,
      orderHint: null,
    };
  }
  if (role === 'inefficient') {
    return {
      action: 'remove',
      audit,
      assigned: null,
      reason: '该组合无法升星且非标准高星洗卡，建议精简或改为有效配方。',
      summary,
      orderHint: null,
    };
  }
  if (samePoolSteps.length === 0) {
    return {
      action: 'standby',
      audit,
      assigned: null,
      reason: '本批未安排这类卡，可保留作下批备选。',
      summary,
      orderHint,
    };
  }
  /** 合法跨星/同星升星方案（冲 6 / 冲 5 / 升 4 / 升 3）一律判 standby 备用，不再误删。 */
  if (role.startsWith('upgrade-')) {
    return {
      action: 'standby',
      audit,
      assigned: null,
      reason: describeUpgradeStandbyReason(role, summary),
      summary,
      orderHint,
    };
  }
  /** 合法一高两低洗卡方案：5–6 星洗卡与当前留用 4 星时的 4 星洗卡保留备用。 */
  if (source.topStar >= 5) {
    return {
      action: 'standby',
      audit,
      assigned: null,
      reason: `保留这条高星洗卡方案。现用辅料耗尽时，可换成这组低星继续洗 ${source.topStar} 星。`,
      summary,
      orderHint,
    };
  }
  if (keepsFourStar(plan.preferences)) {
    const remainingFours = audit.pool ? plan.remaining[audit.pool][4] : 0;
    const note =
      remainingFours > 0
        ? `预计留有 ${remainingFours} 张 4 星底卡，高星洗完且低星有余时可用这条续洗。`
        : '保留这条 4 星洗卡方案，后续多数量模式补齐低星后可继续使用。';
    return { action: 'standby', audit, assigned: null, reason: note, summary, orderHint };
  }
  return {
    action: 'standby',
    audit,
    assigned: null,
    reason: '当前偏好不留 4 星成品，本批暂不使用 4 星洗卡；若切回多数量太鼓可保留备用。',
    summary,
    orderHint,
  };
}
