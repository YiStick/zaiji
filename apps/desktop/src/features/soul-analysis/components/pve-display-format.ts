/** @file PVE 板块展示格式化工具与通用详情/提升回调载荷定义。 */
import { formatDisplayNumber } from '../../../shared/number-format';
import type { SoulRecord } from '../../../shared/types/account-types';
import type { PveLoadoutResult, PveMetric, PvePanelMode, PveTier } from '../model/pve-types';
import type { AllowedMainAttrsBySlot, UpgradeTargetMode } from '../model/upgrade-advisor-types';
import { stampClassName } from './analysis-format';
import type { AnalysisStampTone } from './analysis-format';

/** 点击任一 PVE 矩阵格、速度输出卡或辅助方案时传递给详情/去提升抽屉的载荷。 */
export interface PveInspectPayload {
  /** 目标唯一标识（供去提升聚合或跳转计算器识别）。 */
  readonly targetId: string;
  /** 详情弹框标题。 */
  readonly title: string;
  /** 主指标数值摘要。 */
  readonly metricSummary: string;
  /** 档位或状态文字。 */
  readonly statusText: string;
  /** 状态色调。 */
  readonly statusTone: AnalysisStampTone;
  /** 补充口径说明。 */
  readonly note?: string | null;
  /** 六件原始御魂。 */
  readonly pieces: readonly SoulRecord[];
  /** 主套装编号（四件套）用于胚子推荐过滤。 */
  readonly focusSuitId?: string | null;
  /** 重点关注副属性键集合，供去提升手数归因使用。 */
  readonly focusKeys?: readonly string[];
  /** 对应的胚子主属性与首领固有校验方向。 */
  readonly targetMode?: UpgradeTargetMode;
  /** 可选 2/4/6 号位主属性精确约束覆写。 */
  readonly allowedMainAttrsBySlot?: AllowedMainAttrsBySlot;
  /** 可选首领固有属性精确约束覆写。 */
  readonly allowedInnateAttrs?: readonly string[];
  /** 打开模式：查看御魂或去提升。 */
  readonly mode: 'view' | 'upgrade';
}

/** 档位对应的中文标签、印章样式类与抽屉色调。 */
export interface PveTierBadgeMeta {
  /** 中文印章文字。 */
  readonly label: string;
  /** 共用印章样式类。 */
  readonly stampClass: string;
  /** 详情抽屉色调。 */
  readonly tone: AnalysisStampTone;
}

/**
 * 将 PVE 判档结果映射为印章样式与展示文本。
 * @param tier 达标/毕业档位。
 * @returns 标签、样式类与色调。
 */
export function getPveTierMeta(tier: PveTier): PveTierBadgeMeta {
  if (tier === 'graduated') {
    return { label: '毕业', stampClass: stampClassName('success'), tone: 'success' };
  }
  if (tier === 'qualified') {
    return { label: '达标', stampClass: stampClassName('info'), tone: 'info' };
  }
  if (tier === 'below') {
    return { label: '未达标', stampClass: stampClassName('warning'), tone: 'warning' };
  }
  return { label: '无解', stampClass: stampClassName('neutral'), tone: 'neutral' };
}

/**
 * 按指标单位与口径（总面板/御魂加成）格式化主目标数值。
 * @param value 原始数值（百分比类以小数计）。
 * @param metric 目标指标类型。
 * @param panelMode 口径模式。
 * @param digits 小数位数上限。
 * @returns 易读的数值文本。
 */
export function formatPveMetricValue(
  value: number,
  metric: PveMetric,
  panelMode: PvePanelMode,
  digits = 2,
): string {
  if (!Number.isFinite(value)) return '—';
  const prefix = panelMode === 'bonus' ? '+' : '';
  if (metric === 'critDamage' || metric === 'effectHit' || metric === 'effectResist') {
    return `${prefix}${formatDisplayNumber(value * 100, Math.min(digits, 2))}%`;
  }
  if (
    metric === 'attackCritDamage' ||
    metric === 'defenseCritDamage' ||
    metric === 'hpCritDamage'
  ) {
    return `${prefix}${Math.round(value).toLocaleString('en-US')}`;
  }
  if (metric === 'speed') {
    return `${prefix}${formatDisplayNumber(value, Math.min(digits, 2))}`;
  }
  return `${prefix}${formatDisplayNumber(value, Math.min(digits, 1))}`;
}

/**
 * 生成紧凑面板明细摘要（如 攻/暴/爆 或 防/暴/爆 或 总速）。
 * @param result 单套配装求解结果。
 * @param digits 小数位数。
 * @returns 单行面板明细文案。
 */
export function formatPvePanelBrief(result: PveLoadoutResult, digits = 1): string {
  if (result.tier === 'empty') return result.reason ?? '当前条件未凑齐六件套';
  const p = result.totalPanel;
  const critText = `${formatDisplayNumber(p.crit * 100, digits)}%`;
  const cdText = `${formatDisplayNumber(p.critDamage * 100, digits)}%`;
  if (result.metric === 'attackCritDamage') {
    return `攻 ${Math.round(p.attack)} · 暴 ${critText} · 爆 ${cdText}`;
  }
  if (result.metric === 'defenseCritDamage') {
    return `防 ${Math.round(p.defense)} · 暴 ${critText} · 爆 ${cdText}`;
  }
  if (result.metric === 'hpCritDamage') {
    return `生 ${Math.round(p.hp)} · 暴 ${critText} · 爆 ${cdText}`;
  }
  if (result.metric === 'defense') {
    return `总防 ${Math.round(p.defense)} · 暴 ${critText}`;
  }
  if (result.metric === 'attack') {
    return `总攻 ${Math.round(p.attack)} · 速 ${formatDisplayNumber(p.speed, 1)}`;
  }
  if (result.metric === 'effectHit') {
    return `总命 ${formatDisplayNumber(p.effectHit * 100, 1)}% · 速 ${formatDisplayNumber(p.speed, 1)}`;
  }
  if (result.metric === 'speed') {
    return `总速 ${formatDisplayNumber(p.speed, 2)}（御魂 +${formatDisplayNumber(result.bonusPanel.speed, 2)}）`;
  }
  return `暴 ${critText} · 爆 ${cdText} · 速 ${formatDisplayNumber(p.speed, 1)}`;
}

export { resolvePveFocusKeys, resolvePveUpgradeMode } from '../model/upgrade-categorized';
