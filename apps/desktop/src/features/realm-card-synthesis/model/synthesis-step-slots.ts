/** @file 从库存和留用规则生成三槽卡种列表与代表卡图标顺序，供顺序列表与方案详情共用。 */
import { CARD_TYPE, GAME_CARD_TYPES } from './synthesis-card-types';
import type { SynthesisRecipe, SynthesisStage } from './synthesis-purpose';
import { recommendedSynthesisTypes } from './synthesis-inventory';
import type { RealmCardStar, StarCounts, SynthesisMaterialPool } from './synthesis-inventory';
import { DEFAULT_SYNTHESIS_PREFERENCES } from './synthesis-preferences';
import type { SynthesisPreferences } from './synthesis-preferences';
import { inferRecipeSlotRoles } from './synthesis-upgrade-catalog';

/** 槽位在当前配方中的材料角色。 */
export type SynthesisSlotRole = 'base' | 'fodder' | 'upgrade';

/** 槽位中某类有库存卡的计数详情。 */
export interface SynthesisSlotCardCount {
  /** 游戏卡种编号。 */
  readonly type: number;
  /** 游戏内名称。 */
  readonly name: string;
  /** 当前星级在库存中的张数。 */
  readonly count: number;
}

/** 单个材料槽的结构化数据，直接驱动图标组与全部勾选名单展示。 */
export interface SynthesisStepSlot {
  /** 槽位序号（1、2、3）。 */
  readonly index: 1 | 2 | 3;
  /** 槽位承担的材料角色。 */
  readonly role: SynthesisSlotRole;
  /** 槽位星级。 */
  readonly star: RealmCardStar;
  /** 允许勾选的全部游戏卡种编号。 */
  readonly allowedTypes: readonly number[];
  /** 当前库存中实际有货的允许卡种，按常用耗材优先与数量降序排列。 */
  readonly ownedTypes: readonly SynthesisSlotCardCount[];
  /** 最多 3 个代表卡种编号，优先展示有库存的常规变异耗材。 */
  readonly previewTypes: readonly number[];
}

/** 单槽默认展示的代表卡上限。 */
const MAX_PREVIEW_TYPES = 3;
/** 常规变异耗材优先序：伞室内最常作材料，其次为未保护的斗鱼、太鼓。 */
const REGULAR_VARIANT_PRIORITY: ReadonlyMap<number, number> = new Map([
  [CARD_TYPE.umbrella, 0],
  [CARD_TYPE.fish, 1],
  [CARD_TYPE.taiko, 2],
]);

/** 构建一条步骤的三个槽位数据。@param pool 材料池。@param stars 三槽星级。@param stage 配方大类。@param byType 按卡种汇总的原库存。@param preferences 当前留用规则。@returns 三个完整槽位。 */
export function buildSynthesisStepSlots(
  pool: SynthesisMaterialPool,
  stars: SynthesisRecipe,
  stage: SynthesisStage,
  byType?: ReadonlyMap<number, Readonly<StarCounts>>,
  preferences: SynthesisPreferences = DEFAULT_SYNTHESIS_PREFERENCES,
): readonly [SynthesisStepSlot, SynthesisStepSlot, SynthesisStepSlot] {
  /** 按统一角色推导生成三槽，洗卡最高星为底卡，升星三槽为升星料。 */
  const roles = inferRecipeSlotRoles(stars, stage);
  function makeSlot(offset: 0 | 1 | 2): SynthesisStepSlot {
    const star = stars[offset];
    const allowedTypes = recommendedSynthesisTypes(pool, star, preferences);
    return buildSlotCardSummary(
      (offset + 1) as 1 | 2 | 3,
      roles[offset],
      star,
      allowedTypes,
      byType,
    );
  }
  return [makeSlot(0), makeSlot(1), makeSlot(2)];
}

/** 针对任意勾选集合汇总库存与代表卡图标。@param index 槽位号。@param role 材料角色。@param star 槽位星级。@param allowedTypes 允许勾选的卡种。@param byType 原库存映射。@returns 单槽结构化数据。 */
export function buildSlotCardSummary(
  index: 1 | 2 | 3,
  role: SynthesisSlotRole,
  star: RealmCardStar,
  allowedTypes: readonly number[],
  byType?: ReadonlyMap<number, Readonly<StarCounts>>,
): SynthesisStepSlot {
  /** ownedTypes 只保留该星级库存大于 0 的允许卡种，并按常规耗材优先、库存降序排好。 */
  const ownedTypes: SynthesisSlotCardCount[] = [];
  if (byType) {
    for (const type of allowedTypes) {
      /** count 为当前角色该星级此卡种的张数。 */
      const count = byType.get(type)?.[star] ?? 0;
      if (count > 0) {
        ownedTypes.push({ type, name: GAME_CARD_TYPES.get(type) ?? `卡种 ${type}`, count });
      }
    }
    ownedTypes.sort(compareOwnedSlotCards);
  }
  /** previewTypes 有货时只取真实库存代表卡，避免混入玩家未持有的限定卡图标；无库存映射时回退允许卡种。 */
  const previewTypes =
    ownedTypes.length > 0
      ? ownedTypes.slice(0, MAX_PREVIEW_TYPES).map((entry) => entry.type)
      : [...allowedTypes].sort(compareFallbackTypes).slice(0, MAX_PREVIEW_TYPES);
  return { index, role, star, allowedTypes, ownedTypes, previewTypes };
}

/** 比较库存代表卡的展示优先级。@param a 前项。@param b 后项。@returns 排序差值。 */
function compareOwnedSlotCards(a: SynthesisSlotCardCount, b: SynthesisSlotCardCount): number {
  /** tierA/tierB 让常规变异耗材排在活动限定特殊卡前面。 */
  const tierA = REGULAR_VARIANT_PRIORITY.has(a.type) ? 0 : 1;
  const tierB = REGULAR_VARIANT_PRIORITY.has(b.type) ? 0 : 1;
  if (tierA !== tierB) return tierA - tierB;
  if (tierA === 0) {
    const orderDiff =
      (REGULAR_VARIANT_PRIORITY.get(a.type) ?? 9) - (REGULAR_VARIANT_PRIORITY.get(b.type) ?? 9);
    if (orderDiff !== 0) return orderDiff;
  }
  return b.count - a.count || a.type - b.type;
}

/** 无库存明细时的默认代表卡排序。@param a 前项卡种。@param b 后项卡种。@returns 排序差值。 */
function compareFallbackTypes(a: number, b: number): number {
  /** 优先展示太阴或伞室内/斗鱼/太鼓等常规卡种。 */
  const rankA = a === CARD_TYPE.taiyin ? -1 : (REGULAR_VARIANT_PRIORITY.get(a) ?? 100 + a);
  const rankB = b === CARD_TYPE.taiyin ? -1 : (REGULAR_VARIANT_PRIORITY.get(b) ?? 100 + b);
  return rankA - rankB;
}
