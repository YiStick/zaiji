/** @file 根据式神基础属性和御魂加成计算常用面板指标。 */

/** 属性加成保留游戏原始小数，百分比 100% 对应 1。 */
export interface PanelStats {
  /** 攻击、生命和防御的基础值或固定加成。 */
  attack: number;
  hp: number;
  defense: number;
  /** 速度、暴击率与暴击伤害。 */
  speed: number;
  crit: number;
  critDamage: number;
  /** 效果命中与效果抵抗，100% 表示为 1。 */
  effectHit: number;
  effectResist: number;
}

/** 御魂和额外属性提供的固定值及百分比加成。 */
export interface PanelBonus extends PanelStats {
  /** 攻击、生命和防御的百分比加成。 */
  attackRate: number;
  hpRate: number;
  defenseRate: number;
}

/** 无御魂及额外加成时的属性增量。 */
export const emptyBonus: PanelBonus = {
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
};

/** 精确满暴门槛（100% 对应小数 1）。 */
export const FULL_CRIT_THRESHOLD = 1;

/** 游戏显示四舍五入可能出现伪满暴的下界（99.5% 起可能进位显示 100% 但实战仍会白字）。 */
export const FAKE_FULL_CRIT_LOWER = 0.995;

/** 精确暴击状态：真满暴、易误判伪满暴（如 99.9%）、未满暴。 */
export type CritPrecisionState = 'full' | 'near-full-white-hit' | 'not-full';

/**
 * 计算基础属性与加成合并后的面板，不包含未传入的套装或战斗效果。
 * @param base 式神不穿御魂时的基础面板。
 * @param bonus 御魂、套装和额外属性的合计加成。
 * @returns 合并后的面板属性，保留游戏原始浮点精度不提前截断。
 */
export function calculatePanel(base: PanelStats, bonus: PanelBonus): PanelStats {
  return {
    attack: base.attack * (1 + bonus.attackRate) + bonus.attack,
    hp: base.hp * (1 + bonus.hpRate) + bonus.hp,
    defense: base.defense * (1 + bonus.defenseRate) + bonus.defense,
    speed: base.speed + bonus.speed,
    crit: base.crit + bonus.crit,
    critDamage: base.critDamage + bonus.critDamage,
    effectHit: base.effectHit + bonus.effectHit,
    effectResist: base.effectResist + bonus.effectResist,
  };
}

/**
 * 严格判定是否真满暴；仅容忍 IEEE 754 机器加法误差，绝不把 99.9% 当作满暴。
 * @param crit 精确暴击率（100% 对应 1）。
 * @returns 是否满足真实满暴。
 */
export function isExactFullCrit(crit: number): boolean {
  if (!Number.isFinite(crit)) return false;
  const epsilon = 16 * Number.EPSILON * Math.max(1, Math.abs(crit));
  return crit + epsilon >= FULL_CRIT_THRESHOLD;
}

/**
 * 识别精确暴击状态，用于向界面输出 99.9% 伪满暴预警。
 * @param crit 精确暴击率（100% 对应 1）。
 * @returns 暴击精度分级状态。
 */
export function critPrecisionState(crit: number): CritPrecisionState {
  if (isExactFullCrit(crit)) return 'full';
  if (Number.isFinite(crit) && crit >= FAKE_FULL_CRIT_LOWER) return 'near-full-white-hit';
  return 'not-full';
}

/**
 * 输出面向玩家的暴击精度中文说明。
 * @param crit 精确暴击率（100% 对应 1）。
 * @returns 精确满暴或伪满暴白字风险说明。
 */
export function formatCritPrecisionNote(crit: number): string {
  if (!Number.isFinite(crit)) return '暴击数值无效';
  const percent = (crit * 100).toFixed(2);
  const state = critPrecisionState(crit);
  if (state === 'full') return `已满暴（精确 ${percent}%）`;
  if (state === 'near-full-white-hit') {
    return `未满暴预警（精确 ${percent}%，游戏内可能进位显示 100% 但实战仍会白字）`;
  }
  return `未满暴（精确 ${percent}%）`;
}

/**
 * 用局部字段构造完整的额外属性对象，避免调用方手写全部 11 项。
 * @param partial 需要覆盖的额外属性字段。
 * @returns 完整的面板加成副本。
 */
export function createPanelBonus(partial?: Partial<PanelBonus>): PanelBonus {
  return { ...emptyBonus, ...partial };
}
