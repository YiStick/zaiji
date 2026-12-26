/** @file 提供 P4 同款库存冗余自适应降级、指标汇总及批次复核，与主分析引擎职责解耦。 */
import type { AccountSnapshot, SoulRecord } from '../../../shared/types/account-types';
import { presetProtection, soulUid } from './preset-protection';
import type { RuleAnalysisSummary, RuleEvaluationRow } from './rule-preset-engine';
import { BOSS_SOUL_SET_NAMES, type SoulRulePreset } from './rule-preset-types';
import { savedSoulPlanUids } from './saved-soul-plans';

/** 汇总本次 v2 满级分析的顶部四项指标统计（含兼容旧别名）。@param rows 全部结果行。@param skippedInPlan 方案跳过数。@returns 汇总对象。 */
export function summarizeRuleRows(
  rows: readonly RuleEvaluationRow[],
  skippedInPlan: number,
): RuleAnalysisSummary {
  let keepCount = 0;
  let protectedCount = 0;
  let strongDiscardCount = 0;
  let moderateDiscardCount = 0;
  let redundancyDiscardCount = 0;
  let needsDataCount = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.status === 'keep') keepCount++;
    else if (row.status === 'protected') protectedCount++;
    else if (row.status === 'needs-data') needsDataCount++;
    else if (row.status === 'candidate') {
      if (row.discardCategory === 'strong') strongDiscardCount++;
      else if (row.discardCategory === 'moderate') moderateDiscardCount++;
      else if (row.discardCategory === 'redundancy') redundancyDiscardCount++;
    }
  }
  return {
    totalAnalyzed: rows.length,
    skippedInPlan,
    keepCount,
    keptCount: keepCount,
    protectedCount,
    candidateCount: strongDiscardCount + moderateDiscardCount + redundancyDiscardCount,
    strongDiscardCount,
    strongCandidateCount: strongDiscardCount,
    moderateDiscardCount,
    redundancyDiscardCount,
    normalCandidateCount: redundancyDiscardCount,
    needsDataCount,
  };
}

/** 计算单件御魂的精确同款分组键：普通套按 套装|号位|主属性|流派，首领额外拼固有属性。@param row 结果行。@returns 分组键或 null。 */
function sameKindKey(row: RuleEvaluationRow): string | null {
  if (row.position === null || !row.mainAttr || row.effectiveUpgrades === null) return null;
  const arch = row.bestArchetype ?? row.bestGroupId ?? 'none';
  if (BOSS_SOUL_SET_NAMES.has(row.setName)) {
    return `${row.setName}|${row.position}|${row.mainAttr}|${row.innateAttr?.key ?? ''}|${arch}`;
  }
  return `${row.setName}|${row.position}|${row.mainAttr}|${arch}`;
}

/**
 * P4 同款库存冗余校验与自适应降级：
 * 统计每个精确同款桶中 `effectiveUpgrades >= excellentUpgrades` 的优秀件总数；
 * 凡未触发 P1 极值保护、且处于基础保留档（`minKeepUpgrades <= eff < excellentUpgrades`）的御魂，
 * 当同款优秀件数达到 `redundancyCount` 时自动降级为 `建议弃置（同款冗余）`。
 * @param rows 全部结果行（原地更新 `excellentSameKindCount` 与冗余降级状态）。
 * @param preset 当前生效规则方案。
 * @returns 无返回值。
 */
export function applySameKindRedundancy(rows: RuleEvaluationRow[], preset: SoulRulePreset): void {
  const { minKeepUpgrades, excellentUpgrades, redundancyCount } = preset.upgradePolicy;
  const buckets = new Map<string, RuleEvaluationRow[]>();
  for (const row of rows) {
    if (row.status === 'needs-data' || row.status === 'protected') continue;
    const key = sameKindKey(row);
    if (!key) continue;
    const list = buckets.get(key);
    if (list) list.push(row);
    else buckets.set(key, [row]);
  }
  for (const bucket of buckets.values()) {
    const excellentTotal = bucket.filter(
      (item) => (item.effectiveUpgrades ?? 0) >= excellentUpgrades,
    ).length;
    for (const row of bucket) {
      const eff = row.effectiveUpgrades ?? 0;
      const otherExcellent = excellentTotal - (eff >= excellentUpgrades ? 1 : 0);
      row.excellentSameKindCount = otherExcellent;
      row.betterSameKindCount = otherExcellent;
      if (
        row.status === 'keep' &&
        !row.protectionReason &&
        eff >= minKeepUpgrades &&
        eff < excellentUpgrades &&
        otherExcellent >= redundancyCount
      ) {
        const reason = `强化命中 ${eff} 次，同款已有 ${otherExcellent} 个强化命中 ≥ ${excellentUpgrades} 次`;
        row.status = 'candidate';
        row.severity = 'redundancy';
        row.discardCategory = 'redundancy';
        row.failReason = reason;
        row.reasons = [reason];
      }
    }
  }
}

function sameAttrRecord(
  left: Readonly<Record<string, unknown>> | null | undefined,
  right: Readonly<Record<string, unknown>> | null | undefined,
): boolean {
  const a = left ?? {};
  const b = right ?? {};
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((key) => Object.hasOwn(b, key) && a[key] === b[key]);
}

/** 核对缓存或报告中的御魂记录与当前实时库存实例是否拥有完全一致的 UID 与关键属性指纹。 */
export function hasSameSoulFingerprint(left: SoulRecord, right: SoulRecord): boolean {
  const uidA = soulUid(left.uid);
  const uidB = soulUid(right.uid);
  return (
    uidA !== null &&
    uidA === uidB &&
    Number(left.suitId ?? 0) === Number(right.suitId ?? 0) &&
    Number(left.equipId ?? 0) === Number(right.equipId ?? 0) &&
    left.strongLevel === right.strongLevel &&
    left.inPlan === right.inPlan &&
    (left.singleAttr ?? 0) === (right.singleAttr ?? 0) &&
    sameAttrRecord(left.baseAttrs, right.baseAttrs) &&
    sameAttrRecord(left.randomAttrs, right.randomAttrs)
  );
}

/** 按唯一 UID 建立当前快照御魂查找表；存在重复 UID 的异常条目自动剔除拒绝匹配。 */
export function indexUniqueLiveSouls(snapshot: AccountSnapshot): Map<string, SoulRecord> {
  const map = new Map<string, SoulRecord>();
  const dup = new Set<string>();
  for (const soul of snapshot.souls ?? []) {
    const uid = soulUid(soul.uid);
    if (!uid || dup.has(uid)) continue;
    if (map.has(uid)) {
      map.delete(uid);
      dup.add(uid);
    } else {
      map.set(uid, soul);
    }
  }
  return map;
}

/**
 * 复核用户在规则引擎报告中勾选的待弃置批次，防止误含方案中、未知或已达保留线的御魂。
 * @param snapshot 当前角色快照。
 * @param rows 当前分析报告条目。
 * @param selected 已勾选 UID 列表。
 * @param freshRows 按当前生效方案重算的最新结果条目。
 * @returns 批次复核结果。
 */
export function verifyRuleBatchRows(
  snapshot: AccountSnapshot,
  rows: readonly RuleEvaluationRow[],
  selected: readonly string[],
  freshRows: readonly RuleEvaluationRow[],
): { ready: boolean; reasons: string[]; preservedPresets: number } {
  const byUid = new Map(rows.map((r) => [r.uid, r]));
  const current = new Map(freshRows.map((r) => [r.uid, r]));
  const inventoryByUid = indexUniqueLiveSouls(snapshot);
  const planned = savedSoulPlanUids(snapshot);
  const presets = presetProtection(snapshot);
  const reasons: string[] = [];
  if (!selected.length || new Set(selected).size !== selected.length)
    reasons.push('批次为空或存在重复编号');
  for (const uid of selected) {
    const row = byUid.get(uid);
    const liveSoul = inventoryByUid.get(uid);
    if (
      !row ||
      row.status !== 'candidate' ||
      !liveSoul ||
      !hasSameSoulFingerprint(row.soul, liveSoul)
    )
      reasons.push('批次包含未知、已保留或其他快照的实例');
    if (planned.has(uid)) reasons.push('批次包含游戏“方案中”的御魂');
    if (row?.soul.inPlan !== false || liveSoul?.inPlan !== false)
      reasons.push('方案占用状态未读全，请重新读取角色');
    if (current.get(uid)?.status !== 'candidate')
      reasons.push('本批部分御魂已达到保留线或资料发生变化，请重新分析');
  }
  return {
    ready: reasons.length === 0,
    reasons: [...new Set(reasons)],
    preservedPresets: presets.count,
  };
}
