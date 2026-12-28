/** @file 严格基于游戏原始 randomAttrRolls 统计六星 +15 首领输出与普通输出传家宝御魂。 */
import { suitNameById, suitNameOf } from '../../../shared/catalog/soul-suit-index';
import type { SoulRecord } from '../../../shared/types/account-types';
import { fieldToPanelBonusKey } from './pve-hero-stats';
import type { HeirloomAccumulator, PveHeirloomReport } from './pve-heirloom-types';
import {
  addRollBucket,
  checkOutputMainAttr,
  createHeirloomAccumulator,
  finalizeHeirloomAccumulator,
  toRollBucket,
} from './pve-heirloom-types';
import { pveOutputSuitPresets } from './pve-output-presets';
import { buildSoulBuckets } from './soul-buckets';
import type { AnalyzableSoul, SoulBuckets } from './soul-buckets-types';

export type {
  HeirloomRollBucket,
  PveHeirloomCategorySummary,
  PveHeirloomEntry,
  PveHeirloomReport,
  PveHeirloomRollCounts,
  PveHeirloomSuitSummary,
} from './pve-heirloom-types';

/** 套装编号到官方标准名的无原型静态字典。 */
const suitNames: Readonly<Record<string, string>> = suitNameById;

/** 输出向首领御魂套装编号集合（荒骷髅、鬼灵歌伎、土蜘蛛、地震鲶、天羽羽斩、八咫镜）。 */
export const bossOutputSuitIds: readonly string[] = [
  '300052',
  '300077',
  '300050',
  '300053',
  '300095',
  '300094',
];

/** 13 套主流普通输出四件套编号集合。 */
export const normalOutputSuitIds: readonly string[] = pveOutputSuitPresets.map(
  (item) => item.suitId,
);

/** 无速纯输出有效副属性集合（仅攻击加成、暴击、暴击伤害）。 */
const noSpeedOutputSubstats = new Set([
  'attackAdditionRate',
  'critRateAdditionVal',
  'critPowerAdditionVal',
]);

/** 带速输出有效副属性集合（攻击加成、暴击、暴击伤害、速度）。 */
const withSpeedOutputSubstats = new Set([
  'attackAdditionRate',
  'critRateAdditionVal',
  'critPowerAdditionVal',
  'speedAdditionVal',
]);

/** 评估单件已通过套装、六星 +15 与固有校验的御魂并累计到对应分类桶。 */
function recordHeirloomCandidate(
  acc: HeirloomAccumulator,
  item: AnalyzableSoul,
  innateKey: string | null,
): void {
  const mainCheck = checkOutputMainAttr(item.position, item.soul.baseAttrs);
  if (!mainCheck.allowWithSpeed) return;
  const rollInfo = item.rollInfo;
  if (!rollInfo || rollInfo.upgradeTotal !== 5) {
    acc.insufficientRollCount += 1;
    return;
  }

  const rolls = item.soul.randomAttrRolls as ReadonlyArray<readonly [string, number]>;
  const keys = Object.keys(rollInfo.counts);
  const initialRolls = rolls.slice(0, rollInfo.initialLegs);
  const upgradeRolls = rolls.slice(rollInfo.initialLegs);

  /** 带速输出全中：全部生成与强化 5 手均落在 {攻%/暴/爆/速}，无废词条。 */
  const matchWithSpeed =
    mainCheck.allowWithSpeed && keys.every((key) => withSpeedOutputSubstats.has(key));
  /** 无速纯输出全中：强化 5 手均命中 {攻%/暴/爆} 且初始含输出腿。 */
  const initialNoSpeedCount = initialRolls.filter(([key]) => noSpeedOutputSubstats.has(key)).length;
  const allUpgradesPureDps = upgradeRolls.every(([key]) => noSpeedOutputSubstats.has(key));
  const matchNoSpeed = mainCheck.allowNoSpeed && initialNoSpeedCount >= 1 && allUpgradesPureDps;
  if (!matchWithSpeed && !matchNoSpeed) return;

  const substatRolls: Record<string, number> = {};
  for (const key of keys) substatRolls[key] = rollInfo.counts[key] + 1;
  const noSpeedRolls = matchNoSpeed ? initialNoSpeedCount + 5 : 0;
  const effectiveRolls = matchWithSpeed ? rollInfo.totalEvents : noSpeedRolls;
  const suitSummary = acc.suitMap.get(item.suitId)!;

  if (matchWithSpeed) {
    const bucket = toRollBucket(rollInfo.totalEvents);
    acc.totalWithSpeed += 1;
    suitSummary.withSpeedCount += 1;
    addRollBucket(acc.withSpeedByRolls, bucket);
    addRollBucket(suitSummary.byRolls, bucket);
    if (!matchNoSpeed) acc.speedInclusiveOnlyCount += 1;
  }
  if (matchNoSpeed) {
    const bucket = toRollBucket(noSpeedRolls);
    acc.totalNoSpeed += 1;
    suitSummary.noSpeedCount += 1;
    addRollBucket(acc.noSpeedByRolls, bucket);
    addRollBucket(suitSummary.noSpeedByRolls, bucket);
  }

  acc.entries.push({
    soul: item.soul,
    suitId: item.suitId,
    suitName: suitNameOf(item.suitId, item.suitId),
    position: item.position,
    initialLegs: rollInfo.initialLegs,
    initialNoSpeedLegs: initialNoSpeedCount,
    totalRolls: effectiveRolls,
    noSpeedRolls,
    rollBucket: toRollBucket(effectiveRolls),
    matchNoSpeed,
    matchWithSpeed,
    innateKey,
    substatRolls,
  });
}

/**
 * 统计仓库中全部六星 +15 首领输出御魂与普通输出御魂传家宝。
 * 直接传入 `SoulBuckets` 时按目标套装分桶 O(匹配件数) 扫描并零重复解析 `rollInfo`。
 * @param source 账号原始御魂数组或已预分桶的 `SoulBuckets`。
 * @returns 首领输出传家宝与普通输出传家宝聚合报告。
 */
export function analyzePveHeirlooms(
  source: readonly SoulRecord[] | SoulBuckets,
): PveHeirloomReport {
  const buckets = Array.isArray(source) ? buildSoulBuckets(source) : (source as SoulBuckets);
  const bossAcc = createHeirloomAccumulator(bossOutputSuitIds, suitNames);
  const normalAcc = createHeirloomAccumulator(normalOutputSuitIds, suitNames);

  for (const suitId of bossOutputSuitIds) {
    bossAcc.insufficientInnateCount += buckets.missingInnateMaxBySuit.get(suitId) ?? 0;
    const slots = buckets.bySuitSlot.get(suitId);
    if (!slots) continue;
    for (let slot = 0; slot < 6; slot++) {
      for (const item of slots[slot]) {
        const panelKey = item.innateAttr ? fieldToPanelBonusKey[item.innateAttr.key] : null;
        if (panelKey !== 'attackRate' && panelKey !== 'crit') continue;
        recordHeirloomCandidate(bossAcc, item, panelKey);
      }
    }
  }
  for (const suitId of normalOutputSuitIds) {
    const slots = buckets.bySuitSlot.get(suitId);
    if (!slots) continue;
    for (let slot = 0; slot < 6; slot++) {
      for (const item of slots[slot]) recordHeirloomCandidate(normalAcc, item, null);
    }
  }

  return {
    bossOutput: finalizeHeirloomAccumulator(bossAcc),
    normalOutput: finalizeHeirloomAccumulator(normalAcc),
  };
}
