/** @file 依据配方大类、材料池与星级判定细粒度合成目的，区分同星与跨星升星文案。 */
import type { RealmCardStar, SynthesisMaterialPool } from './synthesis-inventory';
import { DEFAULT_SYNTHESIS_PREFERENCES } from './synthesis-preferences';
import type { SynthesisPreferences } from './synthesis-preferences';
import { calculateOutcomeStarRange, isSameStarRecipe } from './synthesis-upgrade-catalog';

/** 配方大类：非太阴洗卡、太阴搏变异、升星（含同星与跨星）。 */
export type SynthesisStage = 'variant-reroll' | 'taiyin-reroll' | 'upgrade';
/** 合成材料在游戏中的三个星级槽。 */
export type SynthesisRecipe = readonly [RealmCardStar, RealmCardStar, RealmCardStar];

/** 细粒度合成目的，供步骤卡片与方案详情直接渲染目的标签与说明。 */
export type SynthesisPurpose =
  | 'reroll-variant-high'
  | 'reroll-variant-four'
  | 'reroll-taiyin-high'
  | 'reroll-taiyin-four'
  | 'upgrade-variant-six'
  | 'upgrade-taiyin-six'
  | 'upgrade-variant-five'
  | 'upgrade-taiyin-five'
  | 'upgrade-four-base'
  | 'upgrade-three-base';

/** 单步目的的简短标签与一句业务解释。 */
export interface SynthesisPurposeCopy {
  /** 步骤目的短标签，例如「保 6 星洗太鼓」「省 5 星冲 6 星」。 */
  readonly label: string;
  /** 为什么在当前顺序做这一步。 */
  readonly detail: string;
}

/** 判定细粒度合成目的。@param stage 配方大类。@param pool 材料池。@param stars 三槽星级。@returns 目的枚举值。 */
export function classifyStepPurpose(
  stage: SynthesisStage,
  pool: SynthesisMaterialPool,
  stars: SynthesisRecipe,
): SynthesisPurpose {
  const topStar = Math.max(...stars);
  if (stage === 'variant-reroll') {
    return topStar <= 4 ? 'reroll-variant-four' : 'reroll-variant-high';
  }
  if (stage === 'taiyin-reroll') {
    return topStar <= 4 ? 'reroll-taiyin-four' : 'reroll-taiyin-high';
  }
  const [, ceiling] = calculateOutcomeStarRange(stars);
  if (ceiling === 6) return pool === 'variant' ? 'upgrade-variant-six' : 'upgrade-taiyin-six';
  if (ceiling === 5) return pool === 'variant' ? 'upgrade-variant-five' : 'upgrade-taiyin-five';
  if (ceiling === 4) return 'upgrade-four-base';
  return 'upgrade-three-base';
}

/** 格式化降序紧凑星级组合文案，例如 5+4+3。@param stars 三槽星级。@returns 紧凑配方文本。 */
function formatCompactStars(stars: SynthesisRecipe): string {
  return [...stars].sort((a, b) => b - a).join('+');
}

/** 生成目的短标签与说明。@param purpose 细粒度目的。@param stars 三槽星级。@param preferences 当前目标偏好。@returns 供展示的目的文案。 */
export function describeStepPurpose(
  purpose: SynthesisPurpose,
  stars: SynthesisRecipe,
  preferences: SynthesisPreferences = DEFAULT_SYNTHESIS_PREFERENCES,
): SynthesisPurposeCopy {
  /** targetName 是第一级主目标名称，sameStar 区分三同星与跨星省料升星。 */
  const targetName = preferences.target === 'taiko' ? '太鼓' : '斗鱼';
  const topStar = Math.max(...stars);
  const sameStar = isSameStarRecipe(stars);
  const formula = formatCompactStars(stars);
  switch (purpose) {
    case 'reroll-variant-high':
      return {
        label: `保 ${topStar} 星洗${targetName}`,
        detail: `用低星非太阴辅料重洗 ${topStar} 星变异底卡，保底不降星且必出变异卡。`,
      };
    case 'reroll-variant-four':
      return {
        label: '保 4 星洗成品',
        detail: '多数量模式保留 4 星张数，用低星辅料直接洗 4 星变异卡。',
      };
    case 'reroll-taiyin-high':
      return {
        label: `${topStar} 星太阴搏变异`,
        detail: `用低星太阴搭配 ${topStar} 星太阴底卡搏变异，先拿到 ${topStar} 星变异底卡或目标卡。`,
      };
    case 'reroll-taiyin-four':
      return {
        label: '4 星太阴搏变异',
        detail: '多数量模式不损耗 4 星底卡数量，用低星太阴直接搏 4 星变异卡。',
      };
    case 'upgrade-variant-six':
      return sameStar
        ? {
            label: `${topStar} 星非太阴冲 6 星`,
            detail: `三张 ${topStar} 星变异卡同星升星，向上补充 ${topStar === 5 ? '6 星' : '5–6 星'}变异底卡或成品。`,
          }
        : {
            label: '省 5 星冲 6 星',
            detail: `跨星组合（${formula}）保底 5 星且上限 6 星，比三张 5 星更省高星非太阴底卡。`,
          };
    case 'upgrade-taiyin-six':
      return sameStar
        ? {
            label: `${topStar} 星太阴冲 6 星`,
            detail: `三张 ${topStar} 星太阴同星升星，保底 ${topStar} 星并争取升出 6 星底卡。`,
          }
        : {
            label: '省 5 星太阴冲 6 星',
            detail: `太阴跨星组合（${formula}）保底 5 星且上限 6 星，节省 5 星太阴冲刺高星底卡。`,
          };
    case 'upgrade-variant-five':
      return sameStar
        ? {
            label: `${topStar} 星非太阴升 5 星`,
            detail: `三张 ${topStar} 星变异卡同星升星，向上造 4–5 星变异底卡。`,
          }
        : {
            label: '跨星冲 5 星造底卡',
            detail: `用非太阴 ${formula} 跨星升星，保底 4 星且可升至 5 星，节省 4 星底卡。`,
          };
    case 'upgrade-taiyin-five':
      return sameStar
        ? {
            label: `${topStar} 星太阴升 5 星`,
            detail: `三张 ${topStar} 星太阴同星升星，向上造 4–5 星底卡并搏变异。`,
          }
        : {
            label: '太阴跨星冲 5 星',
            detail: `用太阴 ${formula} 跨星升星，保底 4 星且可升至 5 星，补充高星底卡。`,
          };
    case 'upgrade-four-base':
      return sameStar
        ? {
            label: `${topStar} 星升 4 星造底卡`,
            detail: `三张 ${topStar} 星同星升星，向上补充 4 星底卡。`,
          }
        : {
            label: '跨星升 4 星造底卡',
            detail: `用 ${formula} 跨星升星，保底 ${topStar} 星且可升至 4 星，更省 3 星材料。`,
          };
    case 'upgrade-three-base':
      return sameStar
        ? {
            label: '1 星升 3 星蓄水',
            detail: '三张 1 星同星升星，向上蓄水 2–3 星升星胚胎。',
          }
        : {
            label: '跨星升 3 星蓄水',
            detail: `用 ${formula} 跨星升星，保底 2 星且可升至 3 星，更省 2 星材料。`,
          };
  }
}
