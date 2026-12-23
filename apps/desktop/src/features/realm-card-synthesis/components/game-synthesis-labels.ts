/** @file 统一方案操作、两级目标、材料类别、配方角色和槽位展示数据的界面用语。 */
import type { RealmCardRecipeSlotData } from '@zaiji/game-assets';
import type { GameSynthesisScheme, GameSynthesisSlot } from '../model/game-synthesis-code';
import {
  describeGameSchemeSummary,
  type GameSchemeAction,
  type GameSchemeAdvice,
  type GameSchemeSummary,
} from '../model/game-synthesis-optimization';
import { GAME_CARD_TYPES } from '../model/synthesis-card-types';
import type {
  RealmCardStar,
  SynthesisMaterialPool,
  SynthesisStock,
} from '../model/synthesis-inventory';
import type { SynthesisStage, SynthesisStepSlot } from '../model/synthesis-plan';
import type {
  SynthesisPreferences,
  SynthesisStrategy,
  SynthesisTarget,
} from '../model/synthesis-preferences';
import { buildSlotCardSummary } from '../model/synthesis-step-slots';
import { inferRecipeSlotRoles, type RecipeRole } from '../model/synthesis-upgrade-catalog';

/** 保留、修改、删除只描述本批建议，待检查者仍需核对勾选。 */
export const GAME_SCHEME_ACTION_LABELS: Record<GameSchemeAction, string> = {
  keep: '保留',
  edit: '建议修改',
  remove: '本批可删',
  review: '待检查',
  standby: '备用',
};

/** 配方用途角色的标准中文短标签。 */
export const RECIPE_ROLE_LABELS: Record<RecipeRole, string> = {
  reroll: '洗卡种',
  'upgrade-6': '冲 6 星',
  'upgrade-5': '冲 5 星',
  'upgrade-4': '升 4 星',
  'upgrade-3': '升 3 星',
  inefficient: '低效消耗',
};

/** 配方类别的游戏内称呼。 */
export const SYNTHESIS_POOL_LABELS: Record<SynthesisMaterialPool, string> = {
  taiyin: '太阴符咒',
  variant: '非太阴',
};

/** 第一级目标卡种名称。 */
export const SYNTHESIS_TARGET_LABELS: Record<SynthesisTarget, string> = {
  taiko: '太鼓',
  fish: '斗鱼',
};

/** 第二级合成策略主文案与副注。 */
export const SYNTHESIS_STRATEGY_LABELS: Record<SynthesisStrategy, string> = {
  quantity: '多数量',
  'six-star': '多 6 星',
};
export const SYNTHESIS_STRATEGY_HINTS: Record<SynthesisStrategy, string> = {
  quantity: '4–6 星',
  'six-star': '冲 6 星',
};

/** 生成方案中从左到右的槽位星级文字。@param slots 三个槽位。@returns 包含星级单位的文字。 */
export function formatSynthesisSlots(slots: readonly GameSynthesisSlot[]): string {
  return formatSynthesisRecipe(slots.map((slot) => slot.star));
}

/** 格式化合成用星级。@param stars 三张投入卡的星级。@returns 保留原顺序的星级文字。 */
export function formatSynthesisRecipe(stars: readonly RealmCardStar[]): string {
  return stars.map((star) => `${star} 星`).join(' + ');
}

/** 将卡种编号转换为游戏内显示名称。@param type 游戏卡种编号。@returns 已登记名称或编号占位。 */
function typeToName(type: number): string {
  return GAME_CARD_TYPES.get(type) ?? `卡种 ${type}`;
}

/** 将步骤槽位模型转为共享组件展示数据。@param slots 步骤中的三个槽位。@returns 纯展示槽位数组。 */
export function mapStepSlotsToRecipeData(
  slots: readonly SynthesisStepSlot[],
): readonly RealmCardRecipeSlotData[] {
  return slots.map((slot) => ({
    star: slot.star,
    role: slot.role,
    label: `槽位 ${slot.index}`,
    previewNames: slot.previewTypes.map(typeToName),
    candidateNames: slot.allowedTypes.map(typeToName),
  }));
}

/**
 * 将游戏方案槽位转为共享组件展示数据，按星级与阶段推导底卡/垫卡/升星角色。
 * @param slots 原方案或建议槽位。
 * @param stock 当前库存。
 * @param stage 可选已知合成阶段；缺省时由三槽星级自动推导。
 * @returns 纯展示槽位数组。
 */
export function mapGameSlotsToRecipeData(
  slots: readonly GameSynthesisSlot[],
  stock: SynthesisStock | null,
  stage?: SynthesisStage,
): readonly RealmCardRecipeSlotData[] {
  /** roles 根据配方星级推导每个槽位的真实角色，避免一律标成垫卡。 */
  const roles = inferRecipeSlotRoles(
    slots.map((slot) => slot.star),
    stage,
  );
  return slots.map((slot, index) => {
    /** summary 复用模型层的库存与代表卡排序规则，保证两页签一致。 */
    const summary = buildSlotCardSummary(
      (index + 1) as 1 | 2 | 3,
      roles[index] ?? 'fodder',
      slot.star,
      slot.types,
      stock?.byType,
    );
    return {
      star: summary.star,
      role: summary.role,
      label: `槽位 ${summary.index}`,
      previewNames: summary.previewTypes.map(typeToName),
      candidateNames: summary.allowedTypes.map(typeToName),
    };
  });
}

/**
 * 获取游戏内原方案的用途分类与预期结果摘要；无库存时回退纯配方说明。
 * @param scheme 导入的游戏方案。
 * @param pool 审计判定的材料池，混合池时为空。
 * @param advice 已生成的优化建议，未读库存时为空。
 * @param preferences 可选当前合成偏好。
 * @returns 原方案用途与预期结果摘要。
 */
export function resolveGameSchemeDisplaySummary(
  scheme: GameSynthesisScheme,
  pool: SynthesisMaterialPool | null,
  advice: GameSchemeAdvice | null,
  preferences?: SynthesisPreferences,
): GameSchemeSummary {
  return advice?.summary ?? describeGameSchemeSummary(scheme, pool, preferences);
}
