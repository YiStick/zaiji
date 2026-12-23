/** @file 单次全库预解析与按 suitId × position 建桶索引，支持直接复用公共分桶避免重复扫描库存。 */
import {
  assistSuitNames,
  bossSuitNames,
  suitNameById,
} from '../../../shared/catalog/soul-suit-index';
import type { SoulRecord } from '../../../shared/types/account-types';
import { singleBonus } from '../../soul-calculator/bonuses';
import { setBonus } from '../../soul-calculator/hero-panels';
import type { PanelBonus } from '../../soul-calculator/hero-panels';
import { soulPosition, soulStar } from '../../souls/souls';
import { decodeSoulPanelBonus, fieldToPanelBonusKey } from './pve-hero-stats';
import type { PveMainAttrKey, PveMetric } from './pve-types';
import type { SoulBuckets } from './soul-buckets-types';

/** 套装编号到官方名称的静态字典。 */
const suitNames: Readonly<Record<string, string>> = suitNameById;

/** 单颗完成预解码的御魂条目。 */
export interface IndexedSoul {
  /** 原始御魂记录。 */
  soul: SoulRecord;
  /** 规范字符串形式的套装编号。 */
  suitId: string;
  /** 1 至 6 号位。 */
  position: number;
  /** 合并主、副与首领固有后的原始属性加成。 */
  bonus: PanelBonus;
  /** 主属性字段键集合，用于快速过滤 2 速、4 命等位置约束。 */
  mainAttrKeys: readonly string[];
  /** 是否为首领御魂。 */
  isBoss: boolean;
  /** 首领固有属性对应的面板键，普通御魂为空。 */
  innateKey: keyof PanelBonus | null;
  /** 普通御魂的两件套加成键与数值；首领或未知套装为空。 */
  setBonusKey: keyof PanelBonus | null;
  setBonusValue: number;
}

/** 一次性构建完成的全库御魂分桶索引。 */
export interface PveSoulIndex {
  /** 按 1..6 号位归类的全库合法御魂（索引 0 闲置）。 */
  byPosition: IndexedSoul[][];
  /** 按 suitId -> 1..6 号位归类的二维桶，供固定套装与单套剪枝 O(1) 读取。 */
  bySuitAndPos: Map<string, IndexedSoul[][]>;
  /** 按两件套加成类型分组的普通套装编号列表，便于精确求解散件与 2+2+2。 */
  suitsByBonusKey: Map<keyof PanelBonus, string[]>;
  /** 按套装记录因缺失首领 singleAttr 被跳过的件数。 */
  missingInnateBySuit: Map<string, number>;
  /** 筛选范围内因缺失首领固有属性被跳过的御魂总件数。 */
  totalMissingInnate: number;
}

/** 建桶过滤选项。 */
export interface BuildIndexOptions {
  /** 是否仅纳入强化 +15 的御魂。 */
  maxLevelOnly: boolean;
  /** 是否仅纳入六星御魂。 */
  sixStarOnly: boolean;
}

/** 创建 7 槽位数组（1..6 号位有效）。@returns 空位置桶数组。 */
function createPositionSlots(): IndexedSoul[][] {
  return [[], [], [], [], [], [], []];
}

/** 将一条解码后的御魂压入位置桶、套装×位置桶与两件套分类表。 */
function appendIndexedEntry(
  byPosition: IndexedSoul[][],
  bySuitAndPos: Map<string, IndexedSoul[][]>,
  suitsByBonusKey: Map<keyof PanelBonus, string[]>,
  registeredSuits: Set<string>,
  entry: IndexedSoul,
): void {
  byPosition[entry.position].push(entry);
  let suitSlots = bySuitAndPos.get(entry.suitId);
  if (!suitSlots) {
    suitSlots = createPositionSlots();
    bySuitAndPos.set(entry.suitId, suitSlots);
  }
  suitSlots[entry.position].push(entry);
  if (entry.setBonusKey && !registeredSuits.has(entry.suitId)) {
    registeredSuits.add(entry.suitId);
    const list = suitsByBonusKey.get(entry.setBonusKey) ?? [];
    list.push(entry.suitId);
    suitsByBonusKey.set(entry.setBonusKey, list);
  }
}

/**
 * 复用公共 `SoulBuckets` 构建六星 +15 PVE 分桶索引，避免重复扫描原始库存与重复解析位置/星级/首领固有。
 * @param buckets 已完成的公共御魂分桶。
 * @returns 与 `buildPveSoulIndex(souls, { maxLevelOnly: true, sixStarOnly: true })` 完全等价的索引。
 */
export function buildPveSoulIndexFromBuckets(buckets: SoulBuckets): PveSoulIndex {
  const byPosition = createPositionSlots();
  const bySuitAndPos = new Map<string, IndexedSoul[][]>();
  const suitsByBonusKey = new Map<keyof PanelBonus, string[]>();
  const registeredSuits = new Set<string>();
  const missingInnateBySuit = new Map<string, number>(buckets.missingInnateMaxBySuit);
  let totalMissingInnate = 0;
  for (const count of missingInnateBySuit.values()) totalMissingInnate += count;

  for (const item of buckets.maxSixStar) {
    if (!suitNames[item.suitId] || !item.soul.baseAttrs) continue;
    const innateKey = item.innateAttr ? (fieldToPanelBonusKey[item.innateAttr.key] ?? null) : null;
    const predecoded =
      item.innateAttr && innateKey ? { key: innateKey, value: item.innateAttr.value } : false;
    const bonus = decodeSoulPanelBonus(item.soul, predecoded);
    if (!bonus) continue;
    const effect = setBonus(item.suitId);
    appendIndexedEntry(byPosition, bySuitAndPos, suitsByBonusKey, registeredSuits, {
      soul: item.soul,
      suitId: item.suitId,
      position: item.position,
      bonus,
      mainAttrKeys: Object.keys(item.soul.baseAttrs),
      isBoss: item.isBoss,
      innateKey,
      setBonusKey: effect ? effect.key : null,
      setBonusValue: effect ? effect.value : 0,
    });
  }

  return { byPosition, bySuitAndPos, suitsByBonusKey, missingInnateBySuit, totalMissingInnate };
}

/**
 * 一次性扫描账号御魂并按 suitId × position 建桶，剔除助势、非满级/非六星及缺失首领固有记录。
 * @param souls 账号原始御魂列表。
 * @param options 强化等级与星级过滤开关。
 * @returns 供全部矩阵格与辅助方案复用的内存索引。
 */
export function buildPveSoulIndex(
  souls: readonly SoulRecord[],
  options: BuildIndexOptions,
): PveSoulIndex {
  const byPosition = createPositionSlots();
  const bySuitAndPos = new Map<string, IndexedSoul[][]>();
  const suitsByBonusKey = new Map<keyof PanelBonus, string[]>();
  const registeredSuits = new Set<string>();
  const missingInnateBySuit = new Map<string, number>();
  let totalMissingInnate = 0;

  for (const soul of souls) {
    const position = soulPosition(soul.equipId);
    if (position === null) continue;
    if (options.maxLevelOnly && soul.strongLevel !== 15) continue;
    if (options.sixStarOnly && soulStar(soul.equipId) !== 6) continue;
    const suitId = String(soul.suitId ?? '');
    const suitName = suitNames[suitId];
    if (!suitName || assistSuitNames.has(suitName)) continue;

    const innate = singleBonus(soul);
    if (innate === null) {
      totalMissingInnate += 1;
      missingInnateBySuit.set(suitId, (missingInnateBySuit.get(suitId) ?? 0) + 1);
      continue;
    }
    const bonus = decodeSoulPanelBonus(soul, innate);
    if (!bonus || !soul.baseAttrs) continue;

    const effect = setBonus(suitId);
    appendIndexedEntry(byPosition, bySuitAndPos, suitsByBonusKey, registeredSuits, {
      soul,
      suitId,
      position,
      bonus,
      mainAttrKeys: Object.keys(soul.baseAttrs),
      isBoss: bossSuitNames.has(suitName),
      innateKey: innate ? innate.key : null,
      setBonusKey: effect ? effect.key : null,
      setBonusValue: effect ? effect.value : 0,
    });
  }

  return { byPosition, bySuitAndPos, suitsByBonusKey, missingInnateBySuit, totalMissingInnate };
}

/**
 * 判断首领御魂的固有属性在当前指标下是否属于有效固有（零临时集合分配热路径）。
 * 若当前指标无任何匹配的首领固有种类（如纯速度、非满暴纯爆伤），则不拦截合法首领御魂。
 * @param innateKey 首领固有属性键。
 * @param metric 目标指标。
 * @param requireFullCrit 是否要求满暴。
 * @returns 是否通过「仅限有效固有」过滤。
 */
export function isEffectiveBossInnate(
  innateKey: keyof PanelBonus | null,
  metric: PveMetric,
  requireFullCrit: boolean,
): boolean {
  if (!innateKey) return false;
  if (requireFullCrit && innateKey === 'crit') return true;
  if (metric === 'attackCritDamage' || metric === 'attack') return innateKey === 'attackRate';
  if (metric === 'defenseCritDamage' || metric === 'defense') return innateKey === 'defenseRate';
  if (metric === 'hpCritDamage' || metric === 'hp') return innateKey === 'hpRate';
  if (metric === 'effectHit') return innateKey === 'effectHit';
  if (metric === 'effectResist') return innateKey === 'effectResist';
  return !requireFullCrit;
}

/**
 * 对单个位置桶应用主属性约束与「仅限有效固有首领」过滤。
 * @param list 原始位置桶。
 * @param allowedMainAttrs 该位置允许的主属性键（空或未传表示不限）。
 * @param validInnateOnly 是否启用仅限有效固有过滤。
 * @param metric 当前求解指标。
 * @param requireFullCrit 是否要求满暴。
 * @returns 满足前置条件的候选子集。
 */
export function filterSlotCandidates(
  list: readonly IndexedSoul[],
  allowedMainAttrs: readonly PveMainAttrKey[] | undefined,
  validInnateOnly: boolean,
  metric: PveMetric,
  requireFullCrit: boolean,
): IndexedSoul[] {
  const hasMainRule = Boolean(allowedMainAttrs && allowedMainAttrs.length > 0);
  if (!hasMainRule && !validInnateOnly) return [...list];
  return list.filter((item) => {
    if (hasMainRule && !allowedMainAttrs!.some((key) => item.mainAttrKeys.includes(key))) {
      return false;
    }
    if (
      validInnateOnly &&
      item.isBoss &&
      !isEffectiveBossInnate(item.innateKey, metric, requireFullCrit)
    ) {
      return false;
    }
    return true;
  });
}
