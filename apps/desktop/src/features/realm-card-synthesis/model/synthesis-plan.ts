/** @file 按两级目标与库存生成结构化合成顺序，输出槽位卡种、合成目的与确定性预期结果。 */
import { allocateQuantityStrategy, allocateSixStarStrategy } from './synthesis-allocator';
import type { RawSynthesisStep } from './synthesis-allocator';
import { describeStepExpectation } from './synthesis-expectation';
import type { SynthesisStepExpectation } from './synthesis-expectation';
import type {
  StarCounts,
  SynthesisInventory,
  SynthesisMaterialPool,
  SynthesisStock,
} from './synthesis-inventory';
import { DEFAULT_SYNTHESIS_PREFERENCES } from './synthesis-preferences';
import type { SynthesisPreferences } from './synthesis-preferences';
import { classifyStepPurpose, describeStepPurpose } from './synthesis-purpose';
import type { SynthesisPurpose, SynthesisRecipe, SynthesisStage } from './synthesis-purpose';
import { buildSynthesisStepSlots } from './synthesis-step-slots';
import type { SynthesisStepSlot } from './synthesis-step-slots';

export type { SynthesisPurpose, SynthesisRecipe, SynthesisStage } from './synthesis-purpose';
export type { StarRange, SynthesisStepExpectation } from './synthesis-expectation';
export type {
  SynthesisSlotCardCount,
  SynthesisSlotRole,
  SynthesisStepSlot,
} from './synthesis-step-slots';

/** 一条能用现有库存执行的完整合成步骤。 */
export interface SynthesisStep {
  /** 在当前合成顺序中的 1 起始序号。 */
  readonly order: number;
  /** 配方大类，供模拟器和旧判断逻辑复用。 */
  readonly stage: SynthesisStage;
  /** 细粒度合成目的标识。 */
  readonly purpose: SynthesisPurpose;
  /** 简洁的合成目的标签，例如「保 6 星洗太鼓」。 */
  readonly purposeLabel: string;
  /** 一句话说明安排本步的原因。 */
  readonly purposeDetail: string;
  /** 三张卡所属的材料池，避免把太阴与非太阴混合。 */
  readonly pool: SynthesisMaterialPool;
  /** 三个材料槽的星级。 */
  readonly stars: SynthesisRecipe;
  /** 本批建议执行次数（洗卡为库存上限，升星默认先试 1 次）。 */
  readonly times: number;
  /** 原库存就本配方最多可连续执行的理论次数。 */
  readonly maxTimes: number;
  /** 三个材料槽的卡种、库存计数与代表图标顺序。 */
  readonly slots: readonly [SynthesisStepSlot, SynthesisStepSlot, SynthesisStepSlot];
  /** 依据游戏确定规则生成的产物区间与续合说明。 */
  readonly expectation: SynthesisStepExpectation;
}

/** 合成计划仅包含本批次数，产物须重新读取后才投入下一批。 */
export interface SynthesisPlan {
  /** 库存、槽位和执行顺序均遵循这一组两级偏好。 */
  readonly preferences: SynthesisPreferences;
  /** 按当前偏好排列的可执行步骤。 */
  readonly steps: readonly SynthesisStep[];
  /** 所有步骤合计的建议次数。 */
  readonly total: number;
  /** 本批投料后剩余的原库存。合成产物要等游戏内实际结果。 */
  readonly remaining: Readonly<Record<SynthesisMaterialPool, Readonly<StarCounts>>>;
}

/** 支持仅传汇总库存（测试）或完整按卡种库存（运行态）。 */
type PlanInventoryInput = SynthesisInventory & Partial<Pick<SynthesisStock, 'byType'>>;

/** 将单条原始配方补全为可直接展示的完整步骤。@param raw 原始配方与次数。@param order 步骤序号。@param byType 按卡种汇总的原库存。@param preferences 当前偏好。@returns 含槽位与预期结果的步骤。 */
export function buildSynthesisStep(
  raw: RawSynthesisStep,
  order: number,
  byType?: ReadonlyMap<number, Readonly<StarCounts>>,
  preferences = DEFAULT_SYNTHESIS_PREFERENCES,
): SynthesisStep {
  /** purpose 与 copy 对应单步细粒度标签和说明。 */
  const purpose = classifyStepPurpose(raw.stage, raw.pool, raw.stars);
  const copy = describeStepPurpose(purpose, raw.stars, preferences);
  return {
    order,
    stage: raw.stage,
    purpose,
    purposeLabel: copy.label,
    purposeDetail: copy.detail,
    pool: raw.pool,
    stars: raw.stars,
    times: raw.times,
    maxTimes: raw.maxTimes,
    slots: buildSynthesisStepSlots(raw.pool, raw.stars, raw.stage, byType, preferences),
    expectation: describeStepExpectation(raw.stage, raw.pool, raw.stars, preferences, raw.maxTimes),
  };
}

/** 生成当前一批结构化排单。@param inventory 已按留用规则归类的库存。@param preferences 两级目标与保护规则。@returns 可直接渲染的有序步骤及余料。 */
export function buildSynthesisPlan(
  inventory: PlanInventoryInput,
  preferences = DEFAULT_SYNTHESIS_PREFERENCES,
): SynthesisPlan {
  /** rawSteps 记录扣减后的原始配方，materials 分别追踪两池余额。 */
  const rawSteps: RawSynthesisStep[] = [];
  const materials: Record<SynthesisMaterialPool, StarCounts> = {
    variant: { ...inventory.variant },
    taiyin: { ...inventory.taiyin },
  };
  if (preferences.strategy === 'six-star') {
    allocateSixStarStrategy(materials, rawSteps, preferences);
  } else {
    allocateQuantityStrategy(materials, rawSteps, preferences);
  }
  const steps = rawSteps.map((raw, index) =>
    buildSynthesisStep(raw, index + 1, inventory.byType, preferences),
  );
  return {
    preferences,
    steps,
    total: steps.reduce((sum, step) => sum + step.times, 0),
    remaining: materials,
  };
}
