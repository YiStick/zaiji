/** @file 按式神编号选取当前角色的最高星级实例，再在同星级内选最高等级。 */
import type { CharacterRecord } from '../../../shared/types/character-types';
import { heroReferences } from './hero-reference';
import { clampHeroLevel, heroLevelRange, isHeroStar } from './hero-levels';
import type { HeroSelection } from './hero-selection';

/** 形态与其来源，手动调整后不再声称当前值来自最高实例。 */
interface HeroChoice {
  /** 实际用于载入裸面板的形态。 */
  selection: HeroSelection;
  /** owned为当前角色实例，fallback为六星40级默认，其他为手动选择。 */
  source: 'owned' | 'fallback' | 'manual' | 'custom';
}

/** 规范化交互输入。@param selection 期望形态。@returns 星级、等级和觉醒相互匹配的形态。 */
export function normalizeHeroSelection(selection: HeroSelection): HeroSelection {
  /** reference用于确认形态存在；star和level不得超出控件区间。 */
  const reference = heroReferences.find((hero) => hero.name === selection.name);
  const star = isHeroStar(selection.star) ? selection.star : 6;
  return {
    name: reference?.name ?? '',
    star,
    level: clampHeroLevel(star, selection.level),
    awake: reference?.canAwaken ? (selection.awake === 'none' ? 'awake' : selection.awake) : 'none',
  };
}

/** 生成选择式神时的默认形态，不拼接不同实例的星级与等级。@param name 式神展示名。@param heroes 当前角色已读取实例，缺失时不能当作已持有。@returns 形态及默认来源。 */
export function defaultHeroChoice(
  name: string,
  heroes?: readonly CharacterRecord[] | null,
): HeroChoice {
  /** reference按稳定编号匹配实例；fallback只在没有有效持有记录时使用。 */
  const reference = heroReferences.find((hero) => hero.name === name);
  const fallback = normalizeHeroSelection({ name, star: 6, level: 40, awake: 'awake' });
  if (!reference) return { selection: fallback, source: 'manual' };
  /** best始终来自一个真实实例；同星同级时优先使用已知已觉醒的实例。 */
  let best: { star: number; level: number; awake?: number | null } | null = null;
  for (const instance of heroes ?? []) {
    if (String(instance.heroId) !== reference.id) continue;
    /** 旧快照的缺失、非整数和越界字段不参与默认，避免伪造实例数据。 */
    const { star, level, awake } = instance;
    if (!isHeroStar(star) || typeof level !== 'number' || !Number.isInteger(level)) continue;
    const range = heroLevelRange(star);
    if (level < range.min || level > range.max) continue;
    if (
      !best ||
      star > best.star ||
      (star === best.star && level > best.level) ||
      (star === best.star && level === best.level && awake === 1 && best.awake !== 1)
    )
      best = { star, level, awake };
  }
  if (!best) return { selection: fallback, source: 'fallback' };
  return {
    selection: normalizeHeroSelection({
      name,
      star: best.star,
      level: best.level,
      awake: best.awake === 0 ? 'unawakened' : 'awake',
    }),
    source: 'owned',
  };
}
