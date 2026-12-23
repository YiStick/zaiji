/** @file 比较合成配方并生成可以照着勾选的推荐槽位。 */
import type { GameSynthesisScheme, GameSynthesisSlot } from './game-synthesis-code';
import { recommendedSynthesisTypes } from './synthesis-inventory';
import type { RealmCardStar, SynthesisStock } from './synthesis-inventory';
import type { SynthesisStep } from './synthesis-plan';
import { DEFAULT_SYNTHESIS_PREFERENCES } from './synthesis-preferences';

/** 生成忽略摆放位置的星级标识。@param stars 三个材料的星级。@returns 同配方的比较值。 */
export function recipeStarKey(stars: readonly RealmCardStar[]): string {
  return [...stars].sort().join('');
}

/** 建议具体槽位配置。@param step 本批步骤。@param original 可复用的方案，空值表示新建。@param preferences 当前留用规则。@returns 保留尽量多原星级位置的槽位。 */
export function recommendGameSynthesisSlots(
  step: SynthesisStep,
  original: GameSynthesisScheme | null,
  preferences = DEFAULT_SYNTHESIS_PREFERENCES,
): GameSynthesisScheme['slots'] {
  /** remaining 依低到高填入无法保持原星级的槽位。 */
  const remaining = [...step.stars].sort();
  const retained = original?.slots.map((slot) => {
    /** at 只从待填星级中匹配一张，重复星级分别计数。 */
    const at = remaining.indexOf(slot.star);
    if (at < 0) return null;
    remaining.splice(at, 1);
    return slot.star;
  });
  /** next 依次分配所有剩余星级。 */
  let next = 0;
  /** 按位置生成目标槽。@param index 槽位索引。@returns 目标星级及可勾选的卡种。 */
  function slotAt(index: number): GameSynthesisSlot {
    /** star 优先沿用原位置上的星级。 */
    const retainedStar = retained?.[index];
    const star = retainedStar ?? remaining[next];
    if (retainedStar == null) next += 1;
    return { star, types: recommendedSynthesisTypes(step.pool, star, preferences) };
  }
  return [slotAt(0), slotAt(1), slotAt(2)];
}

/** 检查原方案能否使用和排单相同的库存。@param original 原槽位。@param target 同星级的建议槽位。@param stock 完整已知库存。@returns 原方案能使用本批同一材料池时为真。 */
export function coversBatchMaterials(
  original: GameSynthesisScheme['slots'],
  target: GameSynthesisScheme['slots'],
  stock: SynthesisStock,
): boolean {
  return original.every((slot, index) => {
    /** 判断当前星级是否有该卡种。@param type 卡种编号。@returns 快照里有卡时为真。 */
    const enabled = (type: number) => (stock.byType.get(type)?.[slot.star] ?? 0) > 0;
    /** defined 是该星级允许入池的卡种。双向检查可排除任何有库存的留用或未核实卡种。 */
    const defined = target[index].types;
    return (
      defined.every((type) => !enabled(type) || slot.types.includes(type)) &&
      slot.types.every((type) => !enabled(type) || defined.includes(type))
    );
  });
}
