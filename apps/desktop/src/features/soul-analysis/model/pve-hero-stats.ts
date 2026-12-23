/** @file 提供固定六星四十级裸面板读取、六件套面板精确核算与达标判档工具。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import {
  calculatePanel,
  emptyBonus,
  heroReferences,
  referencePanel,
  setBonus,
} from '../../soul-calculator/hero-panels';
import type { HeroReference, PanelBonus, PanelStats } from '../../soul-calculator/hero-panels';
import { singleBonus } from '../../soul-calculator/bonuses';
import { soulPosition } from '../../souls/souls';
import type { PveMetric, PvePanelMode, PveTier } from './pve-types';

export {
  buildPveOptionsSignature,
  createDefaultPveAssistOptions,
  createDefaultPveMatrixOptions,
  pveCacheVersion,
} from './pve-options';

/** 单件御魂原始属性字段与计算面板加成键的映射表。 */
export const soulAttrFieldMap: Readonly<Record<keyof PanelBonus, string>> = {
  attack: 'attackAdditionVal',
  hp: 'maxHpAdditionVal',
  defense: 'defenseAdditionVal',
  speed: 'speedAdditionVal',
  crit: 'critRateAdditionVal',
  critDamage: 'critPowerAdditionVal',
  effectHit: 'debuffEnhance',
  effectResist: 'debuffResist',
  attackRate: 'attackAdditionRate',
  hpRate: 'maxHpAdditionRate',
  defenseRate: 'defenseAdditionRate',
};

/** 原始属性字段名到计算面板加成键的反向映射，供复用预解析固有属性时 O(1) 转换。 */
export const fieldToPanelBonusKey: Readonly<Record<string, keyof PanelBonus>> = Object.fromEntries(
  Object.entries(soulAttrFieldMap).map(([panelKey, field]) => [
    field,
    panelKey as keyof PanelBonus,
  ]),
);

/** 全部面板加成字段列表，用于避免反复分配 Object.keys。 */
export const panelBonusKeys = Object.keys(emptyBonus) as (keyof PanelBonus)[];

/** 按式神编号索引的官网六星四十级基准表。 */
const heroRefById = new Map<string, HeroReference>(heroReferences.map((item) => [item.id, item]));

/** 零值基础面板，用于无解时的兜底展示。 */
export const zeroPanelStats: PanelStats = {
  attack: 0,
  hp: 0,
  defense: 0,
  speed: 0,
  crit: 0,
  critDamage: 0,
  effectHit: 0,
  effectResist: 0,
};

/**
 * 读取指定式神的固定六星四十级官网裸面板与基础信息。
 * @param heroId 官网式神编号。
 * @returns 式神引用与六星满级裸面板；未收录时返回空。
 */
export function resolveFixedHeroPanel(
  heroId: string,
): { hero: HeroReference; panel: PanelStats } | null {
  const ref = heroRefById.get(heroId);
  if (!ref) return null;
  return { hero: ref, panel: referencePanel(ref) };
}

/**
 * 解码单件御魂的主属性、副属性与首领固有属性为计算加成对象。
 * @param soul 原始御魂记录。
 * @param predecodedInnate 可选已解析的首领固有属性（传入时跳过重复调用 `singleBonus`）。
 * @returns 成功时返回加成对象；缺少关键属性或缺失首领固有时返回空。
 */
export function decodeSoulPanelBonus(
  soul: SoulRecord,
  predecodedInnate?: { readonly key: keyof PanelBonus; readonly value: number } | false | null,
): PanelBonus | null {
  if (!soul.baseAttrs || !soul.randomAttrs) return null;
  const innate = predecodedInnate !== undefined ? predecodedInnate : singleBonus(soul);
  if (innate === null) return null;
  const bonus: PanelBonus = { ...emptyBonus };
  for (const key of panelBonusKeys) {
    const field = soulAttrFieldMap[key];
    const main = soul.baseAttrs[field] ?? 0;
    const sub = soul.randomAttrs[field] ?? 0;
    if (
      typeof main !== 'number' ||
      !Number.isFinite(main) ||
      typeof sub !== 'number' ||
      !Number.isFinite(sub)
    ) {
      return null;
    }
    bonus[key] = main + sub;
  }
  if (innate) bonus[innate.key] += innate.value;
  return bonus;
}

/**
 * 依据六件原始御魂重新核算完整总面板与纯御魂增量面板（零浮点累计漂移）。
 * @param pieces 选中的六件御魂。
 * @param base 式神裸面板。
 * @returns 总面板、纯御魂增量面板与按 1 至 6 号位排序后的御魂数组。
 */
export function evaluatePvePieces(
  pieces: readonly SoulRecord[],
  base: PanelStats,
): { totalPanel: PanelStats; bonusPanel: PanelStats; sortedPieces: SoulRecord[] } {
  const total: PanelBonus = { ...emptyBonus };
  const counts = new Map<string, number>();
  for (const piece of pieces) {
    const pieceBonus = decodeSoulPanelBonus(piece);
    if (pieceBonus) {
      for (const key of panelBonusKeys) total[key] += pieceBonus[key];
    }
    const suitId = String(piece.suitId ?? '');
    counts.set(suitId, (counts.get(suitId) ?? 0) + 1);
  }
  for (const [suitId, count] of counts) {
    const effect = setBonus(suitId);
    if (effect && count >= 2) {
      total[effect.key] += effect.value * (count === 6 ? 2 : 1);
    }
  }
  const totalPanel = calculatePanel(base, total);
  const bonusPanel: PanelStats = {
    attack: totalPanel.attack - base.attack,
    hp: totalPanel.hp - base.hp,
    defense: totalPanel.defense - base.defense,
    speed: totalPanel.speed - base.speed,
    crit: totalPanel.crit - base.crit,
    critDamage: totalPanel.critDamage - base.critDamage,
    effectHit: totalPanel.effectHit - base.effectHit,
    effectResist: totalPanel.effectResist - base.effectResist,
  };
  const sortedPieces = [...pieces].sort(
    (a, b) => (soulPosition(a.equipId) ?? 0) - (soulPosition(b.equipId) ?? 0),
  );
  return { totalPanel, bonusPanel, sortedPieces };
}

/**
 * 从总面板或御魂增量面板中提取指定指标值。
 * @param totalPanel 最终总面板。
 * @param bonusPanel 纯御魂增量面板。
 * @param metric 目标指标类型。
 * @param panelMode 口径模式。
 * @returns 对应指标数值。
 */
export function extractPveMetricValue(
  totalPanel: PanelStats,
  bonusPanel: PanelStats,
  metric: PveMetric,
  panelMode: PvePanelMode,
): number {
  const source = panelMode === 'bonus' ? bonusPanel : totalPanel;
  if (metric === 'attackCritDamage') return source.attack * source.critDamage;
  if (metric === 'defenseCritDamage') return source.defense * source.critDamage;
  if (metric === 'hpCritDamage') return source.hp * source.critDamage;
  return source[metric];
}

/**
 * 计算与御魂计算器一致的浮点容差，仅容忍机器精度误差，不放宽真实门槛。
 * @param value 实际值。
 * @param threshold 目标下限。
 * @returns 允许的极小浮点误差。
 */
export function constraintEpsilon(value: number, threshold: number): number {
  return 16 * Number.EPSILON * Math.max(1, Math.abs(value), Math.abs(threshold));
}

/**
 * 根据达标线与毕业线判定方案档位。
 * @param value 目标数值。
 * @param qualifiedLine 达标参考线。
 * @param graduatedLine 毕业参考线。
 * @param hasSolution 是否存在有效六件解。
 * @returns 判档结果。
 */
export function judgePveTier(
  value: number,
  qualifiedLine: number,
  graduatedLine: number,
  hasSolution: boolean,
): PveTier {
  if (!hasSolution || !Number.isFinite(value)) return 'empty';
  if (value + constraintEpsilon(value, graduatedLine) >= graduatedLine) return 'graduated';
  if (value + constraintEpsilon(value, qualifiedLine) >= qualifiedLine) return 'qualified';
  return 'below';
}
