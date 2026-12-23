/** @file 御魂雷达透明分段归一化、普通两件套面板加成与各轴核心副属性定义。 */
import type { RadarAnchors, RadarAxisId, RadarTier, SingleStatKind } from './radar-types';
import { suitDirections } from '../../../shared/catalog/soul-directions';

/** 普通两件套属性增量（2/4 件触发一次，6 件触发两次）。 */
export interface TwoPieceBonus {
  /** 对应属性字段键。 */
  key:
    'attackRate' | 'hpRate' | 'defenseRate' | 'crit' | 'critDamage' | 'effectHit' | 'effectResist';
  /** 单次两件套加成值。 */
  value: number;
}

/** 根据套装名称查询普通两件套面板加成；首领与助势返回空。@param suitName 套装名。@returns 加成定义。 */
export function twoPieceBonusOf(suitName: string): TwoPieceBonus | null {
  if (suitDirections['暴击套'].includes(suitName)) return { key: 'crit', value: 0.15 };
  if (suitDirections['攻击套'].includes(suitName)) return { key: 'attackRate', value: 0.15 };
  if (suitDirections['生命套'].includes(suitName)) return { key: 'hpRate', value: 0.15 };
  if (suitDirections['防御套'].includes(suitName)) return { key: 'defenseRate', value: 0.3 };
  if (suitDirections['命中套'].includes(suitName)) return { key: 'effectHit', value: 0.15 };
  if (suitDirections['抵抗套'].includes(suitName)) return { key: 'effectResist', value: 0.15 };
  if (suitDirections['暴击伤害'].includes(suitName)) return { key: 'critDamage', value: 0.2 };
  return null;
}

/** 计算给定六件普通套装激活的指定两件套增量总和。@param pieces 六件。@param bonusKey 目标键。@returns 增量。 */
export function sumTwoPieceForKey(
  pieces: ReadonlyArray<{ isBoss: boolean; suitName: string }>,
  bonusKey: TwoPieceBonus['key'],
): number {
  const counts = new Map<string, number>();
  for (const item of pieces) {
    if (!item.isBoss) counts.set(item.suitName, (counts.get(item.suitName) ?? 0) + 1);
  }
  let total = 0;
  for (const [name, count] of counts.entries()) {
    const bonus = twoPieceBonusOf(name);
    if (!bonus || bonus.key !== bonusKey) continue;
    if (count >= 6) total += bonus.value * 2;
    else if (count >= 2) total += bonus.value;
  }
  return total;
}

/** 按公开四档锚点进行透明分段线性映射（25/60/85/100，支持超标杆 100+）。@param value 原始值。@param anchors 锚点。@returns 刻度与档位。 */
export function normalizeByAnchors(
  value: number,
  anchors: RadarAnchors,
): { score: number; tier: RadarTier; exceededTop: boolean } {
  if (!Number.isFinite(value) || value <= 0) {
    return { score: 0, tier: 'below_starter', exceededTop: false };
  }
  if (value < anchors.starter) {
    const score = Math.round(((25 * value) / anchors.starter) * 10) / 10;
    return { score, tier: 'below_starter', exceededTop: false };
  }
  if (value < anchors.pass) {
    const ratio = (value - anchors.starter) / (anchors.pass - anchors.starter);
    return { score: Math.round((25 + 35 * ratio) * 10) / 10, tier: 'starter', exceededTop: false };
  }
  if (value < anchors.graduate) {
    const ratio = (value - anchors.pass) / (anchors.graduate - anchors.pass);
    return { score: Math.round((60 + 25 * ratio) * 10) / 10, tier: 'pass', exceededTop: false };
  }
  if (value < anchors.top) {
    const ratio = (value - anchors.graduate) / (anchors.top - anchors.graduate);
    return { score: Math.round((85 + 15 * ratio) * 10) / 10, tier: 'graduate', exceededTop: false };
  }
  if (value === anchors.top) return { score: 100, tier: 'top', exceededTop: false };
  const span = Math.max(1e-6, anchors.top - anchors.graduate);
  const extra = Math.min(20, (15 * (value - anchors.top)) / span);
  return { score: Math.round((100 + extra) * 10) / 10, tier: 'exceed_top', exceededTop: true };
}

/** 单维方向到副属性键的查表。 */
const SINGLE_STAT_KEY_MAP: Readonly<Record<SingleStatKind, string>> = {
  effectHit: 'debuffEnhance',
  effectResist: 'debuffResist',
  defense: 'defenseAdditionRate',
  hp: 'maxHpAdditionRate',
};

/** 返回不同雷达轴对应的副属性核心键集合与高分/胚子门槛。@param axisId 轴。@param singleKind 单维方向。@returns 核心键与门槛。 */
export function coreKeysForAxis(
  axisId: RadarAxisId,
  singleKind: SingleStatKind,
): { keys: readonly string[]; highThreshold: number; embryoTarget: number } {
  if (axisId === 'speed') return { keys: ['speedAdditionVal'], highThreshold: 4, embryoTarget: 5 };
  if (axisId === 'spd_hit') {
    return { keys: ['speedAdditionVal', 'debuffEnhance'], highThreshold: 5, embryoTarget: 6 };
  }
  if (axisId === 'spd_res') {
    return { keys: ['speedAdditionVal', 'debuffResist'], highThreshold: 5, embryoTarget: 6 };
  }
  if (axisId === 'pure_atk') {
    return { keys: ['attackAdditionRate'], highThreshold: 4, embryoTarget: 5 };
  }
  if (axisId === 'pure_cdmg') {
    return { keys: ['critPowerAdditionVal'], highThreshold: 4, embryoTarget: 5 };
  }
  if (axisId === 'single_stat') {
    return { keys: [SINGLE_STAT_KEY_MAP[singleKind]], highThreshold: 4, embryoTarget: 5 };
  }
  if (axisId === 'def_cdmg') {
    return {
      keys: ['defenseAdditionRate', 'critRateAdditionVal', 'critPowerAdditionVal'],
      highThreshold: 6,
      embryoTarget: 7,
    };
  }
  if (axisId === 'hp_cdmg') {
    return {
      keys: ['maxHpAdditionRate', 'critRateAdditionVal', 'critPowerAdditionVal'],
      highThreshold: 6,
      embryoTarget: 7,
    };
  }
  if (axisId === 'spd_atk_crit') {
    return {
      keys: [
        'speedAdditionVal',
        'attackAdditionRate',
        'critRateAdditionVal',
        'critPowerAdditionVal',
      ],
      highThreshold: 6,
      embryoTarget: 7,
    };
  }
  return {
    keys: ['attackAdditionRate', 'critRateAdditionVal', 'critPowerAdditionVal'],
    highThreshold: 6,
    embryoTarget: 7,
  };
}
