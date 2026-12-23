/** @file 统一计算单步合成的产物星级区间与确定性预期结果，不臆造游戏概率。 */
import { CARD_TYPE } from './synthesis-card-types';
import type { RegularCardType } from './synthesis-card-types';
import type { RealmCardStar, SynthesisMaterialPool } from './synthesis-inventory';
import { DEFAULT_SYNTHESIS_PREFERENCES, keptStarFloor } from './synthesis-preferences';
import type { SynthesisPreferences } from './synthesis-preferences';
import type { SynthesisRecipe, SynthesisStage } from './synthesis-purpose';
import { calculateOutcomeStarRange, isSameStarRecipe } from './synthesis-upgrade-catalog';
import type { StarRange } from './synthesis-upgrade-catalog';

export { calculateOutcomeStarRange } from './synthesis-upgrade-catalog';
export type { StarRange } from './synthesis-upgrade-catalog';

/** 单步合成的确定性预期结果（区分游戏确定规则与统一升星上限公式，不提供未证实概率）。 */
export interface SynthesisStepExpectation {
  /** 产物星级下限与上限。 */
  readonly starRange: StarRange;
  /** 三非太阴必出变异卡时为真；含太阴时无保底变异。 */
  readonly guaranteedVariant: boolean;
  /** 可能产出的常规卡种编号集合。 */
  readonly possibleTypes: readonly RegularCardType[];
  /** 本步可能直接命中主目标留用卡的星级范围，无法命中时为空。 */
  readonly targetHitRange: StarRange | null;
  /** 本步可能命中兼留副卡的星级范围，不留副卡或无法命中时为空。 */
  readonly otherKeptHitRange: StarRange | null;
  /** 面向玩家的一句话预期结果摘要。 */
  readonly summary: string;
  /** 关键规则边界或未命中后的续合去向说明。 */
  readonly note: string;
}

/** 生成单步确定性预期结果。@param stage 配方大类。@param pool 材料池。@param stars 三槽星级。@param preferences 当前目标偏好。@param maxTimes 库存最多可做次数。@returns 预期产物与去向提示。 */
export function describeStepExpectation(
  stage: SynthesisStage,
  pool: SynthesisMaterialPool,
  stars: SynthesisRecipe,
  preferences: SynthesisPreferences = DEFAULT_SYNTHESIS_PREFERENCES,
  maxTimes = 1,
): SynthesisStepExpectation {
  /** starRange 与 guaranteedVariant 来自确定规则与统一星级公式，不附带推测概率。 */
  const starRange = calculateOutcomeStarRange(stars);
  const guaranteedVariant = pool === 'variant';
  const possibleTypes: RegularCardType[] = guaranteedVariant
    ? [CARD_TYPE.taiko, CARD_TYPE.fish, CARD_TYPE.umbrella]
    : [CARD_TYPE.taiko, CARD_TYPE.fish, CARD_TYPE.umbrella, CARD_TYPE.taiyin];
  const otherKind = preferences.target === 'taiko' ? 'fish' : 'taiko';
  const targetHitRange = intersectStarFloor(
    starRange,
    keptStarFloor(preferences.target, preferences),
  );
  const otherKeptHitRange = intersectStarFloor(starRange, keptStarFloor(otherKind, preferences));
  const starText = formatStarRange(starRange);
  const isRerollWithUpside = stage !== 'upgrade' && starRange[1] > starRange[0];
  const summary = buildExpectationSummary(stage, guaranteedVariant, starText, isRerollWithUpside);
  const note = buildExpectationNote(
    stage,
    guaranteedVariant,
    stars,
    starRange,
    maxTimes,
    isRerollWithUpside,
  );
  return {
    starRange,
    guaranteedVariant,
    possibleTypes,
    targetHitRange,
    otherKeptHitRange,
    summary,
    note,
  };
}

/** 计算产出区间与留用门槛的交集。@param range 产物星级区间。@param floor 留用最低星级。@returns 命中的星级范围或空。 */
function intersectStarFloor(range: StarRange, floor: 4 | 5 | null): StarRange | null {
  if (floor === null || range[1] < floor) return null;
  return [Math.max(range[0], floor) as RealmCardStar, range[1]];
}

/** 格式化星级范围文字。@param range 最小与最大星级。@returns 单星或闭区间文字。 */
function formatStarRange(range: StarRange): string {
  return range[0] === range[1] ? `${range[0]} 星` : `${range[0]}–${range[1]} 星`;
}

/** 构造一句话预期产物摘要。@param stage 配方大类。@param guaranteedVariant 是否必出变异。@param starText 星级文字。@param isRerollWithUpside 洗卡同时具备升星上限。@returns 预期摘要。 */
function buildExpectationSummary(
  stage: SynthesisStage,
  guaranteedVariant: boolean,
  starText: string,
  isRerollWithUpside: boolean,
): string {
  if (stage === 'upgrade') {
    return guaranteedVariant
      ? `必出 ${starText}变异卡（太鼓/斗鱼/伞室内）`
      : `产出 ${starText}，有机会升星或变异（无保底变异）`;
  }
  if (isRerollWithUpside) {
    return guaranteedVariant
      ? `必出 ${starText}变异卡（洗卡兼有升星上限）`
      : `产出 ${starText}，洗卡兼有机会升星（无保底变异）`;
  }
  return guaranteedVariant
    ? `必出 ${starText}变异卡（太鼓/斗鱼/伞室内）`
    : `必出 ${starText}，可能变异或仍出太阴`;
}

/** 构造续合去向或风险提示。@param stage 配方大类。@param guaranteedVariant 是否必出变异。@param stars 三槽星级。@param starRange 产物星级区间。@param maxTimes 库存理论次数上限。@param isRerollWithUpside 洗卡兼有升星上限。@returns 规则与操作提示。 */
function buildExpectationNote(
  stage: SynthesisStage,
  guaranteedVariant: boolean,
  stars: SynthesisRecipe,
  starRange: StarRange,
  maxTimes: number,
  isRerollWithUpside: boolean,
): string {
  const [floor, ceiling] = starRange;
  if (stage === 'upgrade') {
    const capText =
      maxTimes > 1 ? `库存最多可试 ${maxTimes} 次，建议先试 1 次；` : '建议先试 1 次；';
    const saveHint = !isSameStarRecipe(stars) ? `跨星组合保底 ${floor} 星省高星，` : '';
    const tail = guaranteedVariant
      ? ceiling >= 6
        ? '升出 6 星底卡后改用一高两低洗卡。'
        : `升出 ${ceiling} 星后可继续向上冲星或洗卡。`
      : '含太阴无保底变异，升出高星或变异后再按结果续合。';
    return `${capText}${saveHint}${tail}`;
  }
  if (isRerollWithUpside) {
    return guaranteedVariant
      ? `保底 ${floor} 星并有机会升至 ${ceiling} 星，未留用卡继续留池洗或冲星。`
      : `含太阴无保底变异；保底 ${floor} 星并有机会升至 ${ceiling} 星，按结果再续合。`;
  }
  return guaranteedVariant
    ? `命中留用卡直接保留，其余 ${floor} 星非太阴留在变异池继续洗。`
    : '含太阴无保底变异；变异出非留用卡转入非太阴池继续洗，不变异仍回太阴池。';
}
