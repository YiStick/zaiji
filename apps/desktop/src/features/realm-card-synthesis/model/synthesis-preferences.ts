/** @file 定义两级结界卡合成目标、留用星级门槛与旧偏好兼容解析。 */

/** 第一级目标：优先追求的收益卡种。 */
export type SynthesisTarget = 'taiko' | 'fish';
/** 第二级策略：多数量保留 4–6 星底卡，多 6 星集中冲刺六星。 */
export type SynthesisStrategy = 'quantity' | 'six-star';
/** 留用保护的最低星级，空值表示不保护、可投入合成。 */
export type KeptStarFloor = 4 | 5 | null;

/** 生成合成顺序时使用的角色偏好。 */
export interface SynthesisPreferences {
  /** 第一级目标卡种：太鼓或斗鱼。 */
  readonly target: SynthesisTarget;
  /** 第二级合成策略：多数量（默认 4–6 星）或多 6 星。 */
  readonly strategy: SynthesisStrategy;
  /** 是否同时保护另一种达标卡；默认开启，避免误消耗高星成品。 */
  readonly keepOther: boolean;
}

/** 当前偏好下的留用保护边界，供目标栏与步骤说明统一复用。 */
export interface SynthesisProtectionRule {
  /** 太鼓留用最低星级；为空表示全部太鼓可作材料。 */
  readonly taikoFloor: KeptStarFloor;
  /** 斗鱼留用最低星级；为空表示全部斗鱼可作材料。 */
  readonly fishFloor: KeptStarFloor;
  /** 主目标卡种的留用描述，例如「4–6 星太鼓」。 */
  readonly primaryLabel: string;
  /** 另一种成品卡的留用描述，例如「5–6 星斗鱼」。 */
  readonly otherLabel: string;
  /** 简洁的当前留用口径总结。 */
  readonly summary: string;
}

/** 面向日常收益的默认选择：多数量拿太鼓，同时保护高星斗鱼。 */
export const DEFAULT_SYNTHESIS_PREFERENCES: SynthesisPreferences = {
  target: 'taiko',
  strategy: 'quantity',
  keepOther: true,
};

/** 计算某类成品卡的留用最低星级。@param kind 太鼓或斗鱼。@param preferences 当前角色偏好。@returns 最低留用星级，不保护时为空。 */
export function keptStarFloor(
  kind: SynthesisTarget,
  preferences: SynthesisPreferences = DEFAULT_SYNTHESIS_PREFERENCES,
): KeptStarFloor {
  /** enabled 表示该卡种处于留用保护范围内。 */
  const enabled = preferences.keepOther || preferences.target === kind;
  if (!enabled) return null;
  if (preferences.strategy === 'six-star') return 5;
  return kind === 'taiko' ? 4 : 5;
}

/** 判断当前偏好是否会留用四星成品。@param preferences 当前角色偏好。@returns 四星洗卡可能直接出留用卡时为真。 */
export function keepsFourStar(
  preferences: SynthesisPreferences = DEFAULT_SYNTHESIS_PREFERENCES,
): boolean {
  return keptStarFloor('taiko', preferences) === 4 || keptStarFloor('fish', preferences) === 4;
}

/** 生成当前偏好对应的留用口径说明。@param preferences 当前角色偏好。@returns 双卡留用门槛与界面可读文案。 */
export function describeProtectionRule(
  preferences: SynthesisPreferences = DEFAULT_SYNTHESIS_PREFERENCES,
): SynthesisProtectionRule {
  /** taikoFloor 和 fishFloor 决定两类卡的实际保护下限。 */
  const taikoFloor = keptStarFloor('taiko', preferences);
  const fishFloor = keptStarFloor('fish', preferences);
  const isSixStar = preferences.strategy === 'six-star';
  const taikoRange = isSixStar ? '5–6 星太鼓' : '4–6 星太鼓';
  const fishRange = '5–6 星斗鱼';
  const primaryLabel = preferences.target === 'taiko' ? taikoRange : fishRange;
  const otherLabel = preferences.target === 'taiko' ? fishRange : taikoRange;
  const baseSummary = preferences.keepOther
    ? `留用 ${taikoRange}和 ${fishRange}`
    : `仅留用 ${primaryLabel}，${otherLabel}可作材料`;
  const summary = isSixStar ? `${baseSummary}（4 星参与冲 6）` : baseSummary;
  return { taikoFloor, fishFloor, primaryLabel, otherLabel, summary };
}

/** 校验并迁移本机保存的新旧偏好。@param saved 未经校验的持久化对象。@returns 合法偏好，格式无效时为空。 */
export function parseSynthesisPreferences(saved: unknown): SynthesisPreferences | null {
  if (!saved || typeof saved !== 'object') return null;
  /** record 作为未知字段字典逐项核验，避免类型断言跳过校验。 */
  const record = saved as Record<string, unknown>;
  const target = record.target;
  if (target !== 'taiko' && target !== 'fish') return null;
  if (
    (record.strategy === 'quantity' || record.strategy === 'six-star') &&
    typeof record.keepOther === 'boolean'
  ) {
    return { target, strategy: record.strategy, keepOther: record.keepOther };
  }
  if (
    (record.priority === 'quantity' || record.priority === 'six' || record.priority === 'five') &&
    typeof record.recycleOther === 'boolean'
  ) {
    /** 旧版 priority='six' 迁移至多 6 星，quantity/five 迁移至多数量；keepOther 取 recycleOther 逻辑非。 */
    return {
      target,
      strategy: record.priority === 'six' ? 'six-star' : 'quantity',
      keepOther: !record.recycleOther,
    };
  }
  return null;
}
