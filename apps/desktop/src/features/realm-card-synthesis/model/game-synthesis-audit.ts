/** @file 检查游戏方案的真实勾选、材料类别、低效白烧风险与单条可合成次数。 */
import type { GameSynthesisScheme, GameSynthesisSlot } from './game-synthesis-code';
import { CARD_TYPE, GAME_CARD_TYPES, isKeptSynthesisCard } from './synthesis-card-types';
import type { SynthesisMaterialPool, SynthesisStock } from './synthesis-inventory';
import { DEFAULT_SYNTHESIS_PREFERENCES } from './synthesis-preferences';
import { calculateOutcomeStarRange, classifyRecipeRole } from './synthesis-upgrade-catalog';

/** 当前方案的库存结果与调整建议。 */
export interface GameSynthesisAudit {
  /** 当前快照里单独使用此方案可凑出的最大次数；未读取库存时为空。 */
  readonly available: number | null;
  /** 混勾材料或没有已知卡种时为空。 */
  readonly pool: SynthesisMaterialPool | null;
  /** 据原方案卡种与星级组合得出的具体调整提示。 */
  readonly issues: readonly string[];
}

/** 复核单条游戏方案。@param scheme 当前方案。@param stock 当前角色库存。@param preferences 本轮留用规则。@returns 独立执行次数与材料风险。 */
export function auditGameSynthesisScheme(
  scheme: GameSynthesisScheme,
  stock: SynthesisStock | null,
  preferences = DEFAULT_SYNTHESIS_PREFERENCES,
): GameSynthesisAudit {
  /** issues 保留每个风险槽位、混池风险及低效星级组合告警。 */
  const issues: string[] = [];
  let hasEmptySlot = false;
  scheme.slots.forEach((slot, index) => {
    /** protectedTypes 是当前槽位选中的达标太鼓或斗鱼。 */
    const protectedTypes = slot.types.filter((type) =>
      isKeptSynthesisCard(type, slot.star, preferences),
    );
    if (protectedTypes.length > 0) {
      const names = protectedTypes.map((type) => GAME_CARD_TYPES.get(type)).join('、');
      issues.push(`槽位 ${index + 1} 建议取消 ${slot.star} 星${names}，避免消耗留用卡。`);
    }
    if (slot.types.length === 0) {
      hasEmptySlot = true;
      issues.push(`槽位 ${index + 1} 需要勾选卡种。`);
    }
  });
  /** types 跨槽位检查勾选，hasTaiyin 和 hasVariant 只根据已知卡种判断材料类别。 */
  const types = scheme.slots.flatMap((slot) => slot.types);
  const hasTaiyin = types.includes(CARD_TYPE.taiyin);
  const hasVariant = types.some((type) => type !== CARD_TYPE.taiyin && GAME_CARD_TYPES.has(type));
  if (hasTaiyin && hasVariant) {
    issues.push('这套方案可能混用太阴与非太阴，合成前建议按材料类别分开。');
  }
  if (types.some((type) => !GAME_CARD_TYPES.has(type))) {
    issues.push('方案含未识别的卡种，次数只按已识别库存估算。');
  }
  /** pool 只有明确同属一类的方案才能当作修改或沿用的模板。 */
  const pool: SynthesisMaterialPool | null =
    hasTaiyin === hasVariant ? null : hasTaiyin ? 'taiyin' : 'variant';
  if (!hasEmptySlot && pool !== null) {
    const stars = scheme.slots.map((slot) => slot.star);
    if (classifyRecipeRole(stars) === 'inefficient') {
      const [floor] = calculateOutcomeStarRange(stars);
      if (floor === 6) {
        issues.push('6 星已达最高星，槽位投入多余高星无法升星，建议改用 1–3 星低星辅料洗卡。');
      } else if (floor >= 4) {
        issues.push(
          '这套星级组合平均星级不足以升星且非一高两低洗卡，会白消耗高星，建议调整为有效升星或洗卡配方。',
        );
      } else {
        issues.push(
          '这套低星组合无法升至更高星级，建议调整为有效升 3/4 星配方（如 2+1+1、3+2+1）。',
        );
      }
    }
  }
  return {
    available: stock ? availableSyntheses(scheme.slots, stock) : null,
    pool,
    issues,
  };
}

/** 对任意槽位组合按共享库存计算上限。@param slots 方案的三个材料槽。@param stock 含所有已识别卡种的库存。@returns 单方案可执行次数。 */
function availableSyntheses(slots: readonly GameSynthesisSlot[], stock: SynthesisStock): number {
  /** materials 记录每批同星同卡种的库存和允许使用它的槽位，只查一次库存。 */
  const materials = new Map<string, { quantity: number; mask: number }>();
  for (const [index, slot] of slots.entries()) {
    const bit = 1 << index;
    for (const type of slot.types) {
      const key = `${slot.star}:${type}`;
      const previous = materials.get(key);
      if (previous) previous.mask |= bit;
      else materials.set(key, { quantity: stock.byType.get(type)?.[slot.star] ?? 0, mask: bit });
    }
  }
  /** totals 按可用槽位组合累加材料，同一批库存只进入一个组合。 */
  const totals = new Array<number>(1 << slots.length).fill(0);
  for (const { quantity, mask } of materials.values()) totals[mask] += quantity;

  /** times 取非空槽位子集中最紧的上限，避免重叠的勾选重复计数。 */
  let times = Number.POSITIVE_INFINITY;
  for (let subset = 1; subset < totals.length; subset += 1) {
    let available = 0;
    for (let mask = 1; mask < totals.length; mask += 1) {
      if (mask & subset) available += totals[mask];
    }
    let slotCount = 0;
    for (let index = 0; index < slots.length; index += 1) {
      if (subset & (1 << index)) slotCount += 1;
    }
    times = Math.min(times, Math.floor(available / slotCount));
  }
  return times;
}
