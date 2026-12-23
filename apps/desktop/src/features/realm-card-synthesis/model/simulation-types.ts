/** @file 定义结界卡模拟线程的输入、产物分支和分项范围。 */
import type { CARD_TYPE } from './synthesis-card-types';
import type { RealmCardStar } from './synthesis-inventory';
import type { SynthesisPlan, SynthesisStep } from './synthesis-plan';
import type { SynthesisMaterialStock } from './synthesis-policy';

/** 每个指标独立取极值，单项上限不一定出现在同一条路径。 */
export const SIMULATION_METRICS = [
  'times',
  'kept',
  'taiko',
  'fish',
  'taiko6',
  'taiko5',
  'taiko4',
  'fish6',
  'fish5',
] as const;

/** 单项指标的最小、最大次数或张数。 */
export type SimulationRange = readonly [min: number, max: number];
/** 包含首手的全程次数及各类新增留用卡的理论极值。 */
export type SimulationBounds = Readonly<
  Record<(typeof SIMULATION_METRICS)[number], SimulationRange>
>;
/** 模拟逐手执行，按星级和材料类别推荐下一张配方。 */
export type SimulationRecipe = Pick<SynthesisStep, 'stage' | 'pool' | 'stars'>;

/** 当前模拟一次请求，不包含账号身份或单张卡记录。 */
export interface SynthesisSimulationRequest {
  /** 已按留用规则归类的两份可用材料。 */
  readonly stock: SynthesisMaterialStock;
  /** 从当前库存可直接执行的首批计划，含偏好及起步试升。 */
  readonly plan: SynthesisPlan;
  /** 缺少常规配方时，在四星太阴足够的条件下允许加试一次。 */
  readonly tryUpgrade: boolean;
}

/** 首手可能产出的星级与卡种，概率未知。 */
export interface SimulationOutcome {
  /** 游戏配置中的产物卡种编号。 */
  readonly type: (typeof CARD_TYPE)[keyof typeof CARD_TYPE];
  /** 由配方推算的产物星级。 */
  readonly star: RealmCardStar;
}

/** 固定首手产物后重新推算其余合成。 */
export interface SimulationBranch {
  /** 用户选择假定的首手产物。 */
  readonly outcome: SimulationOutcome;
  /** 归还首手未留用产物后优先可合的下一手。 */
  readonly next: SimulationRecipe | null;
  /** 包括已确定的首手产物在内。 */
  readonly bounds: SimulationBounds;
}

/** 页面同时得到全区间及每个首手选项，切换产物无需重启计算。 */
export interface SynthesisSimulation {
  /** 首手产物尚未确定的完整区间。 */
  readonly overall: SimulationBounds;
  /** 首手产物的可选情况。 */
  readonly branches: readonly SimulationBranch[];
  /** 分支超过计算预算或线程不可用时，结果为保守外界。 */
  readonly limited: boolean;
}
