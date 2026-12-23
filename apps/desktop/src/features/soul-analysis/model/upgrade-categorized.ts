/** @file 「一键提升筛选」三类分栏（速度 / PVE / 满属性多有效胚子）统一聚合器与 PVE 请求构建器。 */
import { findAssistPlan } from './pve-assist-presets';
import type { PveAssistPlan, PveBatchResult, PveMetric } from './pve-types';
import type { SoulBuckets } from './soul-buckets';
import type { SpeedAnalysisReport } from './speed-types';
import { aggregateGlobalUpgradeEmbryos } from './upgrade-pve-aggregate';
import type {
  AllowedMainAttrsBySlot,
  GlobalUpgradeBuckets,
  GlobalUpgradeFilterItem,
  UpgradeDiagnoseInput,
  UpgradeTargetMode,
} from './upgrade-advisor-types';
import { scanMultiValidEmbryos } from './upgrade-multi-valid';
import { scanSpeedUpgradeEmbryos } from './upgrade-speed-scan';

/**
 * 根据 PVE 目标指标推导「去提升」与「一键提升筛选」关注的重点副属性键列表。
 * @param metric 目标指标类型。
 * @param includeCrit 是否纳入暴击。
 * @param includeSpeed 是否纳入速度。
 * @returns 副属性键数组。
 */
export function resolvePveFocusKeys(
  metric: PveMetric,
  includeCrit: boolean,
  includeSpeed: boolean,
): string[] {
  const keys: string[] = [];
  if (metric === 'attackCritDamage' || metric === 'attack') keys.push('attackAdditionRate');
  if (metric === 'defenseCritDamage' || metric === 'defense') keys.push('defenseAdditionRate');
  if (metric === 'hpCritDamage' || metric === 'hp') keys.push('maxHpAdditionRate');
  if (
    metric === 'attackCritDamage' ||
    metric === 'defenseCritDamage' ||
    metric === 'hpCritDamage' ||
    metric === 'critDamage'
  ) {
    keys.push('critPowerAdditionVal');
  }
  if (metric === 'effectHit') keys.push('debuffEnhance');
  if (metric === 'effectResist') keys.push('debuffResist');
  if (includeCrit) keys.push('critRateAdditionVal');
  if (includeSpeed || metric === 'speed') keys.push('speedAdditionVal');
  return keys;
}

/**
 * 按 PVE 指标与约束精确推导「去提升」的 2/4/6 主属性与首领固有校验模式。
 * @param metric 目标指标类型。
 * @param includeCrit 是否需要满暴。
 * @param includeSpeed 是否兼顾速度。
 * @returns 校验模式。
 */
export function resolvePveUpgradeMode(
  metric: PveMetric,
  includeCrit: boolean,
  includeSpeed: boolean,
): UpgradeTargetMode {
  if (metric === 'speed') return 'speed';
  if (metric === 'effectHit') return 'hit';
  if (metric === 'effectResist') return 'resist';
  if (metric === 'critDamage') return 'pure_cdmg';
  if (metric === 'defenseCritDamage') return 'def_crit';
  if (metric === 'defense') return includeCrit ? 'def_crit' : 'def';
  if (metric === 'hpCritDamage') return 'hp_crit';
  if (metric === 'hp') return includeCrit ? 'hp_crit' : 'hp';
  if (metric === 'attack') {
    if (!includeCrit) return 'pure_atk';
    return includeSpeed ? 'spd_atk_crit' : 'atk_crit';
  }
  return includeSpeed ? 'spd_atk_crit' : 'atk_crit';
}

/**
 * 按辅助方案预设提取 2/4/6 主属性覆写表，供全局聚合与单卡「去提升」抽屉共用。
 * @param planDef 辅助预设方案定义。
 * @param includeCrit 是否要求满暴。
 * @returns 2/4/6 号位主属性覆写字典，无覆写时返回 undefined。
 */
export function resolveAssistMainOverrides(
  planDef: PveAssistPlan | null,
  includeCrit: boolean,
): AllowedMainAttrsBySlot | undefined {
  if (!planDef) return undefined;
  const slots: AllowedMainAttrsBySlot = {};
  for (const pos of [2, 4, 6] as const) {
    const keys = planDef.mainAttrs?.[pos];
    if (keys && keys.length > 0) slots[pos] = keys;
  }
  if (planDef.metric === 'critDamage' && includeCrit && !slots[6]) {
    slots[6] = ['critPowerAdditionVal', 'critRateAdditionVal'];
  }
  return Object.keys(slots).length > 0 ? slots : undefined;
}

/**
 * 基于 PVE 分析结果构建待补强诊断请求，覆盖未毕业的输出矩阵格、雪御前速度输出与 18 位常规辅助。
 * @param pveResult PVE 批量分析结果（可空）。
 * @returns PVE 赛道诊断输入列表。
 */
export function buildPveUpgradeRequests(pveResult: PveBatchResult | null): UpgradeDiagnoseInput[] {
  if (!pveResult) return [];
  const requests: UpgradeDiagnoseInput[] = [];

  if (pveResult.matrix) {
    const colSuitMap = new Map(pveResult.matrix.columns.map((col) => [col.id, col.suitId]));
    const includeCrit = pveResult.matrix.canCrit;
    const focusKeys = resolvePveFocusKeys(pveResult.matrix.metric, includeCrit, false);
    const mode = resolvePveUpgradeMode(pveResult.matrix.metric, includeCrit, false);
    for (const row of pveResult.matrix.rows) {
      for (const cell of row.cells) {
        if (cell.result.tier === 'graduated') continue;
        const twoSuitId = colSuitMap.get(cell.columnId);
        const preferredSuitIds = twoSuitId ? [row.suitId, twoSuitId] : [row.suitId];
        const line =
          cell.result.tier === 'qualified' ? cell.result.graduatedLine : cell.result.qualifiedLine;
        requests.push({
          targetId: `pve:${row.suitId}:${cell.columnId}`,
          targetLabel: `PVE · ${row.suitName}×${cell.columnName}`,
          pieces: cell.result.pieces,
          focusKeys,
          mode,
          preferredSuitIds,
          gapValue: Math.max(0, line - cell.result.value),
        });
      }
    }
  }

  if (pveResult.speedDps) {
    const spdDpsKeys = [
      'critRateAdditionVal',
      'critPowerAdditionVal',
      'attackAdditionRate',
      'speedAdditionVal',
    ] as const;
    for (const entry of pveResult.speedDps.items) {
      if (entry.result.tier === 'graduated') continue;
      const line =
        entry.result.tier === 'qualified' ? entry.result.graduatedLine : entry.result.qualifiedLine;
      requests.push({
        targetId: `speed-dps:${entry.preset.id}`,
        targetLabel: `速度输出 · ${entry.preset.label}`,
        pieces: entry.result.pieces,
        focusKeys: spdDpsKeys,
        mode: 'spd_atk_crit',
        preferredSuitIds: entry.preset.twoSuitId
          ? [entry.preset.fourSuitId, entry.preset.twoSuitId]
          : [entry.preset.fourSuitId],
        gapValue: Math.max(0, line - entry.result.value),
      });
    }
  }

  for (const card of pveResult.assists) {
    for (const plan of card.plans) {
      if (plan.result.tier === 'graduated') continue;
      const planDef = findAssistPlan(plan.planId);
      const includeCrit = planDef ? planDef.requireFullCrit : plan.result.totalPanel.crit >= 0.99;
      const hasSlot2Speed = Boolean(planDef?.mainAttrs?.[2]?.includes('speedAdditionVal'));
      const includeSpeed =
        plan.result.metric === 'speed' || hasSlot2Speed || Boolean(planDef?.minSpeed);
      const preferredSuitIds =
        plan.recipe.kind === 'fourPlusTwo'
          ? plan.recipe.twoSuitId
            ? [plan.recipe.fourSuitId, plan.recipe.twoSuitId]
            : [plan.recipe.fourSuitId]
          : undefined;
      const line =
        plan.result.tier === 'qualified' ? plan.result.graduatedLine : plan.result.qualifiedLine;
      requests.push({
        targetId: `assist:${plan.planId}`,
        targetLabel: `辅助 · ${card.heroName}（${plan.label}）`,
        pieces: plan.result.pieces,
        focusKeys: resolvePveFocusKeys(plan.result.metric, includeCrit, includeSpeed),
        mode: resolvePveUpgradeMode(plan.result.metric, includeCrit, includeSpeed),
        preferredSuitIds,
        allowedMainAttrsBySlot: resolveAssistMainOverrides(planDef, includeCrit),
        gapValue: Math.max(0, line - plan.result.value),
      });
    }
  }

  return requests;
}

/**
 * 一次性构建「一键提升筛选」三大分类桶（速度 / PVE / 满属性多有效胚子）。
 * @param speedReport 板块一一速分析报告。
 * @param pveResult 板块二 PVE 分析结果。
 * @param buckets 预分桶后的全仓御魂数据。
 * @param limit 每个分类桶最多保留的推荐胚子数（默认 30）。
 * @returns 三类分栏胚子桶。
 */
export function buildGlobalUpgradeBuckets(
  speedReport: SpeedAnalysisReport | null,
  pveResult: PveBatchResult | null,
  buckets: SoulBuckets,
  limit = 30,
): GlobalUpgradeBuckets {
  const speed = scanSpeedUpgradeEmbryos(speedReport, buckets, limit);
  const pveRequests = buildPveUpgradeRequests(pveResult);
  const pve = aggregateGlobalUpgradeEmbryos(pveRequests, buckets, limit);
  const multiValid = scanMultiValidEmbryos(buckets, limit);
  return { speed, pve, multiValid };
}

/**
 * 将三类分栏胚子桶按 `embryo.uid` 去重汇总为扁平清单，供顶栏总数展示与旧接口兼容使用。
 * @param upgradeBuckets 三类分栏胚子桶。
 * @returns 去重后的推荐胚子列表。
 */
export function flattenGlobalUpgradeBuckets(
  upgradeBuckets: GlobalUpgradeBuckets,
): GlobalUpgradeFilterItem[] {
  const seen = new Set<string>();
  const merged: GlobalUpgradeFilterItem[] = [];
  for (const item of [
    ...upgradeBuckets.speed,
    ...upgradeBuckets.pve,
    ...upgradeBuckets.multiValid,
  ]) {
    if (seen.has(item.embryo.uid)) continue;
    seen.add(item.embryo.uid);
    merged.push(item);
  }
  return merged;
}
