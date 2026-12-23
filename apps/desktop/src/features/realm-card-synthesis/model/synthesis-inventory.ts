/** @file 复用结界卡类型与实例汇总，将库存分成可合成、达标留用和资料未核实的卡。 */
import { realmCardCatalog } from '../../../shared/catalog/assets';
import type { RealmCard } from '../../../shared/types/asset-types';
import { buildRealmCards } from '../../assets/asset-mapping';
import { CARD_TYPE, GAME_CARD_TYPES, isKeptSynthesisCard } from './synthesis-card-types';
import { DEFAULT_SYNTHESIS_PREFERENCES } from './synthesis-preferences';

/** 结界卡有效星级及库存表的列顺序。 */
export const REALM_CARD_STARS = [1, 2, 3, 4, 5, 6] as const;

/** 合成槽位所接受的星级。 */
export type RealmCardStar = (typeof REALM_CARD_STARS)[number];
/** 按星级保存唯一实例的张数。 */
export type StarCounts = Record<RealmCardStar, number>;
/** 三槽同属的可用材料类别。 */
export type SynthesisMaterialPool = 'taiyin' | 'variant';

/** 合成计划的输入，留用卡和未知卡不进入可用材料。 */
export interface SynthesisInventory {
  /** 一至六星太阴符咒。 */
  readonly taiyin: Readonly<StarCounts>;
  /** 可参加合成的非太阴卡，含四星斗鱼。 */
  readonly variant: Readonly<StarCounts>;
  /** 四至六星的太鼓。 */
  readonly keptTaiko: Readonly<StarCounts>;
  /** 五至六星的斗鱼。 */
  readonly keptFish: Readonly<StarCounts>;
  /** 缺少有效资料或实例身份的卡片记录数。 */
  readonly unclassified: number;
  /** 含留用及未归类记录的库存总张数。 */
  readonly total: number;
}

/** 快照同时提供按游戏卡种编号的原库存，供导入方案核对三个槽位。 */
export interface SynthesisStock extends SynthesisInventory {
  /** 含达标及已识别的预留类型，只有读到的实例才计数。 */
  readonly byType: ReadonlyMap<number, Readonly<StarCounts>>;
}

/** 只允许资产目录中已核实的常规卡种参加合成。 */
const VERIFIED_CARD_NAMES = new Set(
  realmCardCatalog.filter((card) => card.defaultVisible !== false).map((card) => card.name),
);
/** name 与 type 反向关联同一份游戏卡种资料，避免从物品编号猜测。 */
const CARD_TYPES_BY_NAME = new Map([...GAME_CARD_TYPES].map(([type, name]) => [name, type]));
/** 常规非太阴槽的候选卡种，与库存推荐使用同一份目录。 */
const VERIFIED_VARIANT_TYPES = [...GAME_CARD_TYPES]
  .filter(([type, name]) => type !== CARD_TYPE.taiyin && VERIFIED_CARD_NAMES.has(name))
  .map(([type]) => type);

/** 列出配方槽位可勾选的卡种。@param pool 材料类别。@param star 材料星级。@param preferences 当前留用规则。@returns 已核实且不属于留用成品的卡种。 */
export function recommendedSynthesisTypes(
  pool: SynthesisMaterialPool,
  star: RealmCardStar,
  preferences = DEFAULT_SYNTHESIS_PREFERENCES,
): readonly number[] {
  if (pool === 'taiyin') return [CARD_TYPE.taiyin];
  return VERIFIED_VARIANT_TYPES.filter((type) => !isKeptSynthesisCard(type, star, preferences));
}

/** 汇总快照中的结界卡。@param cards 当前角色库存。@param preferences 当前推荐目标和留用规则。@returns 未读取时为空。 */
export function buildSynthesisInventory(
  cards: unknown,
  preferences = DEFAULT_SYNTHESIS_PREFERENCES,
): SynthesisStock | null {
  if (!Array.isArray(cards)) return null;
  /** instances 仅包含可按实例编号去重的记录，rows 沿用资产页的分类及去重。 */
  const instances = cards.filter(isCardInstance);
  const rows = buildRealmCards(instances, realmCardCatalog);
  if (!rows) return null;
  /** 四份库存互斥，合成计划只能消费前两份。 */
  const taiyin = emptyCounts();
  const variant = emptyCounts();
  const keptTaiko = emptyCounts();
  const keptFish = emptyCounts();
  /** byType 保留每种卡的完整数量，即使有些卡不进入推荐。 */
  const byType = new Map<number, StarCounts>();
  /** 缺失、未核实或无法定位的记录单独累计。 */
  let unclassified = cards.length - instances.length;
  let total = unclassified;
  for (const row of rows) {
    /** type 是配置的卡种编号，recorded 汇总已识别的星级。 */
    const type = CARD_TYPES_BY_NAME.get(row.name);
    const recorded = emptyCounts();
    total += row.total;
    if (type === undefined) {
      unclassified += row.total;
      continue;
    }
    byType.set(type, recorded);
    /** verified 表示已核实可用于常规推荐的卡种。 */
    const verified = VERIFIED_CARD_NAMES.has(row.name);
    unclassified += verified ? row.unknownStar : row.total;
    for (const star of REALM_CARD_STARS) {
      /** amount 是该名称和星级的实例数。 */
      const amount = row[`star${star}`];
      recorded[star] = amount;
      if (!verified) continue;
      if (type === CARD_TYPE.taiyin) taiyin[star] += amount;
      else if (isKeptSynthesisCard(type, star, preferences)) {
        (type === CARD_TYPE.taiko ? keptTaiko : keptFish)[star] += amount;
      } else variant[star] += amount;
    }
  }
  return { taiyin, variant, keptTaiko, keptFish, unclassified, total, byType };
}

/** 建立六个独立星级计数。@returns 零张库存。 */
function emptyCounts(): StarCounts {
  return { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
}

/** 校验历史快照的实例记录。@param value 未经校验的记录。@returns 可交给资产目录解析时为真。 */
function isCardInstance(value: unknown): value is RealmCard {
  if (!value || typeof value !== 'object' || !('uid' in value)) return false;
  /** uid 用于去重，itemId 缺失时按未知卡片保留。 */
  const { uid } = value;
  const itemId = 'itemId' in value ? value.itemId : undefined;
  return (
    (typeof uid === 'string' ? uid.length > 0 : Number.isSafeInteger(uid)) &&
    (itemId == null || typeof itemId === 'string' || Number.isSafeInteger(itemId))
  );
}
