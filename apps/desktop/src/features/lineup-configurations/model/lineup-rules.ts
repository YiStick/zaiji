/**
 * @file 实时规则体检引擎（对应底部「问题 N」检查栏），汇总供火、配速、暴击、套装、#TA# 兼容及账号练度核验。
 */
import {
  getSoulMetricMeta,
  isSoulDamageBonusMetric,
} from '../../../shared/model/soul-metric-catalog';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { ORB_PROVIDER_HERO_IDS, ORB_SOUL_SET_IDS } from './lineup-constants';
import { evaluateAccountHealth } from './lineup-account-check';
import type { LineupAccountCheckSummary } from './lineup-account-check';
import { computeSpeedOrder, findStatBound, slotDisplayName } from './lineup-speed-order';
import { resolveSlotCalculatorMetric } from './lineup-stat-adapter';
import type {
  LineupRuleIssue,
  LineupVariant,
  ShikigamiSlotConfig,
  SpeedOrderItem,
} from './lineup-types';
import { collectUnsupportedByTaFields } from './ta-long-mapping';

export { computeSpeedOrder, evaluateAccountHealth };
export type { LineupAccountCheckSummary };

/** 严重级别排序权重。 */
const SEVERITY_ORDER: Readonly<Record<LineupRuleIssue['severity'], number>> = {
  error: 0,
  warning: 1,
  info: 2,
};

/** 规则体检调用选项。 */
export interface EvaluateLineupRulesOptions {
  /** 当前账号快照、文档总档位数及可选自定义供火式神白名单。 */
  readonly snapshot?: AccountSnapshot | null;
  readonly totalVariants?: number;
  readonly orbHeroIds?: ReadonlySet<number>;
}

/** 实时规则体检综合结果。 */
export interface LineupRuleReport {
  /** 全部告警条目（按 error → warning → info 排序）、配速链与账号体检汇总。 */
  readonly issues: readonly LineupRuleIssue[];
  readonly speedOrder: readonly SpeedOrderItem[];
  readonly accountHealth: LineupAccountCheckSummary;
}

/** 检查单个槽位的御魂套装、暴击及属性区间完整性。@param slot 式神槽位。@param idx 序号。@returns 问题列表。 */
function inspectSlotRules(slot: ShikigamiSlotConfig, idx: number): LineupRuleIssue[] {
  if (slot.heroId === null || !slot.soul.enabled) return [];
  const name = slotDisplayName(slot, idx);
  const issues: LineupRuleIssue[] = [];
  for (const bound of slot.soul.bounds) {
    if (bound.min !== null && bound.max !== null && bound.min > bound.max) {
      const statLabel = getSoulMetricMeta(bound.stat)?.name ?? bound.stat;
      issues.push({
        id: `bound-inv-${slot.id}-${bound.stat}`,
        code: 'SPEED_BOUND_INVERTED',
        severity: 'error',
        category: 'offline-rule',
        title: `${name}「${statLabel}」上下限倒挂（${bound.min} > ${bound.max}）`,
        detail: `属性下限 ${bound.min} 高于上限 ${bound.max}，御魂计算器与游戏阵容助手均无法求解。`,
        slotId: slot.id,
      });
    }
  }
  const { pattern, mainSetId, subSetId, twoPieceEffect, thirdSetId } = slot.soul;
  if (pattern === '4+2' && (!mainSetId || !subSetId)) {
    issues.push({
      id: `soul-incomplete-${slot.id}`,
      code: 'INCOMPLETE_SOUL_CONFIG',
      severity: 'warning',
      category: 'offline-rule',
      title: `${name} 的 4+2 御魂组合未填写完整`,
      detail: '已选择 4+2 套装模式，请同时指定主四件套与副两件套，或切换为「4+属性2 / 散件」。',
      slotId: slot.id,
    });
  } else if (pattern === '4+effect' && (!mainSetId || twoPieceEffect === null)) {
    issues.push({
      id: `soul-incomplete-${slot.id}`,
      code: 'INCOMPLETE_SOUL_CONFIG',
      severity: 'warning',
      category: 'offline-rule',
      title: `${name} 的 4+属性两件套配置不完整`,
      detail: '请指定四件套名称并选择两件套属性方向（如暴击+15%或攻击+15%）。',
      slotId: slot.id,
    });
  } else if (pattern === '2+2+2' && (!mainSetId || !subSetId || !thirdSetId)) {
    issues.push({
      id: `soul-incomplete-${slot.id}`,
      code: 'INCOMPLETE_SOUL_CONFIG',
      severity: 'warning',
      category: 'offline-rule',
      title: `${name} 的 2+2+2 组合缺少套装项`,
      detail: '2+2+2 模式需要指定三组两件套，若仅需部分套装可改为「散件」。',
      slotId: slot.id,
    });
  }
  if (isSoulDamageBonusMetric(resolveSlotCalculatorMetric(slot.soul))) {
    const critBound = findStatBound(slot, 'crit');
    const totalMinCrit = (critBound?.min ?? 0) + (slot.soul.extra.crit ?? 0);
    if (totalMinCrit < 100) {
      issues.push({
        id: `dps-crit-${slot.id}`,
        code: 'DPS_CRIT_BELOW_100',
        severity: 'warning',
        category: 'offline-rule',
        title: `主输出 ${name} 暴击下限未满 100%`,
        detail: `当前暴击下限与额外暴击合计为 ${totalMinCrit}%，实战可能出现白字波动；若吃活动 Buff 可在额外属性补充暴击。`,
        slotId: slot.id,
      });
    }
  }
  return issues;
}

/** 执行全量实时规则体检、配速冲突检测、#TA# 兼容核查及账号练度体检。@param variant 阵容档位。@param options 体检选项。@returns 完整体检报告。 */
export function evaluateLineupRules(
  variant: LineupVariant,
  options?: EvaluateLineupRulesOptions,
): LineupRuleReport {
  const issues: LineupRuleIssue[] = [];
  const activeSlots = variant.slots.filter((slot) => slot.heroId !== null);
  const orbSet = options?.orbHeroIds ?? ORB_PROVIDER_HERO_IDS;
  const hasOrbHero = activeSlots.some((slot) => slot.heroId !== null && orbSet.has(slot.heroId));
  if (activeSlots.length > 0 && !hasOrbHero) {
    const hasOrbSoul = activeSlots.some(
      (slot) =>
        (slot.soul.mainSetId && ORB_SOUL_SET_IDS.has(slot.soul.mainSetId)) ||
        (slot.soul.subSetId && ORB_SOUL_SET_IDS.has(slot.soul.subSetId)),
    );
    const hasFireHunling = variant.onmyoji.hunlingId === 101;
    const hint =
      hasOrbSoul || hasFireHunling
        ? '已检测到火灵/招财类供火御魂或火灵契灵，长线或高耗火副本仍建议复核鬼火循环。'
        : '队伍未配置辉夜姬/因幡/千姬/追月/座敷等供火式神，也未携带火灵/招财猫，极易断火。';
    issues.push({
      id: 'team-missing-orb',
      code: 'MISSING_ORB_PROVIDER',
      severity: 'warning',
      category: 'offline-rule',
      title: '当前队伍缺少供火式神',
      detail: hint,
      slotId: null,
    });
  }
  variant.slots.forEach((slot, idx) => issues.push(...inspectSlotRules(slot, idx)));
  const speedOrder = computeSpeedOrder(variant);
  for (let i = 1; i < speedOrder.length; i++) {
    const prev = speedOrder[i - 1];
    const curr = speedOrder[i];
    const validRanges =
      !(prev.minSpeed !== null && prev.maxSpeed !== null && prev.minSpeed > prev.maxSpeed) &&
      !(curr.minSpeed !== null && curr.maxSpeed !== null && curr.minSpeed > curr.maxSpeed);
    if (
      validRanges &&
      prev.minSpeed !== null &&
      curr.maxSpeed !== null &&
      prev.minSpeed < curr.maxSpeed
    ) {
      issues.push({
        id: `speed-overlap-${prev.slotId}-${curr.slotId}`,
        code: 'SPEED_ORDER_OVERLAP',
        severity: 'warning',
        category: 'offline-rule',
        title: `配速区间交叉：${prev.label} 与 ${curr.label}`,
        detail: `${prev.label} 下限(${prev.minSpeed}) 低于 ${curr.label} 上限(${curr.maxSpeed})，可能导致出手顺位乱序。`,
        slotId: curr.isOnmyoji ? prev.slotId : curr.slotId,
      });
    }
  }
  const unsupported = collectUnsupportedByTaFields(variant, options?.totalVariants ?? 1);
  if (unsupported.length > 0) {
    issues.push({
      id: 'ta-compat-summary',
      code: 'TA_COMPAT_DIFF',
      severity: 'info',
      category: 'ta-compat',
      title: `含 ${unsupported.length} 项不写入游戏官方 #TA# 码的扩展配置`,
      detail: `以下内容仅保存在本地与一图流中，导出游戏官方 #TA# 长码时不会写入：${unsupported.join('、')}。`,
      slotId: null,
    });
  }
  const accountHealth = evaluateAccountHealth(variant, options?.snapshot);
  issues.push(...accountHealth.issues);
  issues.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  return { issues, speedOrder, accountHealth };
}
