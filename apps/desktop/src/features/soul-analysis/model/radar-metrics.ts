/** @file 御魂雷达库存预处理：复用公共分桶分流六星+15成品、0~14级胚子、排除助势并校验真实强化记录。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import soulCatalog from '../../../shared/catalog/data/soul-catalog.json';
import { getSoulEnhancementCounts } from '../../souls/scoring';
import { buildSoulBuckets } from './soul-buckets';
import type { AnalyzableSoul, SoulBuckets } from './soul-buckets-types';
export type { TwoPieceBonus } from './radar-normalize';
export {
  coreKeysForAxis,
  normalizeByAnchors,
  sumTwoPieceForKey,
  twoPieceBonusOf,
} from './radar-normalize';

/** 套装编号到中文规范名称的只读索引。 */
const CATALOG_NAMES: Readonly<Record<string, string>> = soulCatalog;

/** 单件御魂预处理后的数值结构。 */
export interface ParsedRadarSoul {
  /** 原始御魂记录。 */
  soul: SoulRecord;
  /** 实例标识字符串。 */
  uid: string;
  /** 套装编号与规范中文名。 */
  suitId: string;
  suitName: string;
  /** 1~6 号位、星级与强化等级。 */
  position: number;
  star: number;
  strongLevel: number;
  /** 是否为首领御魂。 */
  isBoss: boolean;
  /** 主属性键名（首位有效键）。 */
  mainAttrKey: string | null;
  /** 合并主、副及首领固有后的全属性数值（百分比按小数）。 */
  attack: number;
  attackRate: number;
  defense: number;
  defenseRate: number;
  hp: number;
  hpRate: number;
  speed: number;
  subSpeed: number;
  crit: number;
  critDamage: number;
  effectHit: number;
  effectResist: number;
  /** 由真实 rattr 校验得到的各副属性总出现次数（生成+强化），缺失或异常为空。 */
  hitCounts: Record<string, number> | null;
}

/** 预处理汇总结果。 */
export interface PreparedRadarInventory {
  /** 可参与面板计算的六星 +15 普通与首领成品。 */
  mature: ParsedRadarSoul[];
  /** 可参与潜力外圈评估的六星 0~14 级普通胚子。 */
  embryos: ParsedRadarSoul[];
  /** 被排除的助势御魂数量。 */
  excludedAssistCount: number;
  /** 缺失有效强化记录的六星 +15 成品数量。 */
  missingRattrCount: number;
  /** 缺失固有属性的首领御魂数量。 */
  missingSingleAttrCount: number;
}

/** 将强化次数映射转换为总出现次数映射（生成 1 次 + 强化次数）。@param counts 强化次数映射。@returns 出现次数字典。 */
function countsToHits(counts: Readonly<Record<string, number>>): Record<string, number> {
  const hits: Record<string, number> = {};
  for (const [key, count] of Object.entries(counts)) hits[key] = count + 1;
  return hits;
}

/** 当公共分桶强化剖面缺失时回退核验 `getSoulEnhancementCounts`。@param soul 御魂。@returns 出现次数字典或空。 */
function extractHitCounts(soul: SoulRecord): Record<string, number> | null {
  const enhanced = getSoulEnhancementCounts(soul.randomAttrs, soul.randomAttrRolls);
  return enhanced ? countsToHits(enhanced) : null;
}

/** 将公共分桶条目直接转换为雷达预处理结构，零重复解码位置、星级与固有属性。 */
function fromAnalyzableSoul(item: AnalyzableSoul): ParsedRadarSoul | null {
  if (!item.soul.baseAttrs || !item.soul.randomAttrs) return null;
  const base = item.baseValues;
  const rand = item.subValues;
  const innKey = item.innateAttr ? item.innateAttr.key : null;
  const innVal = item.innateAttr ? item.innateAttr.value : 0;
  const total3 = (key: string): number =>
    (base[key] ?? 0) + (rand[key] ?? 0) + (innKey === key ? innVal : 0);
  const hitCounts = item.rollInfo
    ? countsToHits(item.rollInfo.counts)
    : extractHitCounts(item.soul);
  return {
    soul: item.soul,
    uid: item.uid,
    suitId: item.suitId,
    suitName: CATALOG_NAMES[item.suitId] ?? item.soul.name ?? '',
    position: item.position,
    star: item.star,
    strongLevel: item.level,
    isBoss: item.isBoss,
    mainAttrKey: item.mainAttr,
    attack: (base.attackAdditionVal ?? 0) + (rand.attackAdditionVal ?? 0),
    attackRate: total3('attackAdditionRate'),
    defense: (base.defenseAdditionVal ?? 0) + (rand.defenseAdditionVal ?? 0),
    defenseRate: total3('defenseAdditionRate'),
    hp: (base.maxHpAdditionVal ?? 0) + (rand.maxHpAdditionVal ?? 0),
    hpRate: total3('maxHpAdditionRate'),
    speed: item.speedTotal,
    subSpeed: item.speedSub,
    crit: item.critTotal,
    critDamage: (base.critPowerAdditionVal ?? 0) + (rand.critPowerAdditionVal ?? 0),
    effectHit: item.hitTotal,
    effectResist: item.resistTotal,
    hitCounts,
  };
}

/**
 * 复用公共 `SoulBuckets` 生成御魂雷达分流库存，避免全板块流水线重复遍历 15,500 件原始库存。
 * @param buckets 预分桶结果。
 * @returns 分流后的雷达预处理库存。
 */
export function prepareRadarInventoryFromBuckets(buckets: SoulBuckets): PreparedRadarInventory {
  const mature: ParsedRadarSoul[] = [];
  const embryos: ParsedRadarSoul[] = [];
  let missingRattrCount = 0;
  for (const item of buckets.maxSixStar) {
    const parsed = fromAnalyzableSoul(item);
    if (!parsed) continue;
    if (!parsed.hitCounts) missingRattrCount += 1;
    mature.push(parsed);
  }
  for (const item of buckets.embryos) {
    if (item.isBoss) continue;
    const parsed = fromAnalyzableSoul(item);
    if (parsed) embryos.push(parsed);
  }
  return {
    mature,
    embryos,
    excludedAssistCount: buckets.diagnostics.excludedAssistCount,
    missingRattrCount,
    missingSingleAttrCount: buckets.missingBossInnateCount,
  };
}

/** 预处理全库御魂，分流六星+15成品、0~14级胚子并统计缺失与排除项。@param souls 原始库存。@returns 分流库存。 */
export function prepareRadarInventory(souls: readonly SoulRecord[]): PreparedRadarInventory {
  return prepareRadarInventoryFromBuckets(buildSoulBuckets(souls));
}
