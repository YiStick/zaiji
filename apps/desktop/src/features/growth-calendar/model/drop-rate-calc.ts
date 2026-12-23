/** @file 御魂爆率与刷取建议的纯计算与格式化函数，不依赖 React、DOM 或存储适配。 */
import {
  DROP_RATE_BENCHMARK_300,
  DUNGEON_TRACK_META,
  PERMANENT_DUNGEON_DROP_RATES,
} from '../data/soul-drop-dungeons';
import { DROP_RATE_GOAL_PRESETS, WEEKLY_BUDGET_OPTIONS } from '../data/soul-drop-goals';
import type {
  DropRateDungeonItem,
  DropRateDungeonTrackGroup,
  DropRateDungeonTrackMeta,
  DropRateGoalId,
  DropRateGoalPreset,
  DropRateMatchState,
  DropRateMetricFields,
  DropRateMetricMode,
  FormattedDropRateMetric,
  WeeklyBudgetOption,
  WeeklyBudgetSegment,
  WeeklyBudgetSummary,
} from './drop-rate-types';

/** 千分位数字格式化器，统一输出如 2,160 的体力数字。 */
const numberFormatter = new Intl.NumberFormat('zh-CN');

/** 标识已带限定词的指标文案，避免拼接辅助文本时重复出现「约」。 */
const qualifiedMetricPrefix = /^(?:约|至多|至少)/;

/** 获取默认勾选的四项周常预算标识列表。@param options 预算选项列表。@returns 默认选中项 ID 列表。 */
export function getDefaultWeeklyBudgetIds(
  options: readonly WeeklyBudgetOption[] = WEEKLY_BUDGET_OPTIONS,
): readonly string[] {
  return options.filter((option) => option.defaultSelected).map((option) => option.id);
}

/** 格式化非负整数为千分位文本。@param value 待格式化数值。@returns 千分位字符串。 */
export function formatStaminaNumber(value: number): string {
  /** safeValue 将异常或负值兜底为 0，避免界面出现 NaN 或负体力。 */
  const safeValue = Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
  return numberFormatter.format(safeValue);
}

/** 格式化单项预算消耗文本。@param option 预算选项。@returns 单值或区间体力标签。 */
export function formatBudgetOptionCost(option: WeeklyBudgetOption): string {
  if (option.staminaMin === option.staminaMax) {
    return `${formatStaminaNumber(option.staminaMin)}体`;
  }
  return `${formatStaminaNumber(option.staminaMin)}–${formatStaminaNumber(option.staminaMax)}体`;
}

/**
 * 汇总勾选项目的每周体力消耗、六星估算与堆叠占比条。
 * @param selectedIds 当前已勾选的预算项标识集合或数组。
 * @param options 全量预算项配置，默认使用内置周常清单。
 * @returns 实时预算汇总结果。
 */
export function calculateWeeklyBudget(
  selectedIds: Iterable<string>,
  options: readonly WeeklyBudgetOption[] = WEEKLY_BUDGET_OPTIONS,
): WeeklyBudgetSummary {
  /** selectedSet 去除重复标识，activeOptions 保持配置原顺序渲染占比条。 */
  const selectedSet = new Set(selectedIds);
  const activeOptions = options.filter((option) => selectedSet.has(option.id));
  let staminaMin = 0;
  let staminaMax = 0;
  let estimatedSixStars = 0;
  let hasPendingSixStar = false;

  for (const option of activeOptions) {
    staminaMin += option.staminaMin;
    staminaMax += option.staminaMax;
    estimatedSixStars += option.estimatedSixStars;
    if (option.isPendingSixStar) hasPendingSixStar = true;
  }

  /** staminaRangeLabel 在上下限相等时显示单值，否则以短破折号连接区间。 */
  const staminaRangeLabel =
    staminaMin === staminaMax
      ? formatStaminaNumber(staminaMin)
      : `${formatStaminaNumber(staminaMin)}–${formatStaminaNumber(staminaMax)}`;
  const sixStarLabel = buildSixStarSummaryLabel(
    activeOptions.length,
    estimatedSixStars,
    hasPendingSixStar,
  );
  /** totalRef 以最大体力总和为分母，为空时回退 1 防止除零。 */
  const totalRef = Math.max(staminaMax, 1);
  const segments: WeeklyBudgetSegment[] = activeOptions.map((option) => ({
    id: option.id,
    name: option.name,
    widthPercent: Math.round((option.staminaMax / totalRef) * 1000) / 10,
    tone: option.tone,
  }));

  return {
    staminaMin,
    staminaMax,
    staminaRangeLabel,
    estimatedSixStars,
    sixStarLabel,
    hasPendingSixStar,
    selectedCount: activeOptions.length,
    segments,
  };
}

/** 构造六星产出提示文案。@param selectedCount 已选项数。@param sixStars 六星数。@param hasPending 是否含真蛇。@returns 徽章文案。 */
function buildSixStarSummaryLabel(
  selectedCount: number,
  sixStars: number,
  hasPending: boolean,
): string {
  if (selectedCount === 0) return '未勾选项目';
  if (sixStars === 0 && hasPending) return '六星产出待核实';
  if (hasPending) return `约 ${formatStaminaNumber(sixStars)}+ 六星（不含真蛇）`;
  return `约 ${formatStaminaNumber(sixStars)}+ 六星`;
}

/** 查找目标速配方案，未命中时回落至全览推荐。@param goalId 目标标识。@param presets 方案列表。@returns 对应方案配置。 */
export function getDropRateGoalPreset(
  goalId: DropRateGoalId,
  presets: readonly DropRateGoalPreset[] = DROP_RATE_GOAL_PRESETS,
): DropRateGoalPreset {
  return presets.find((preset) => preset.id === goalId) ?? presets[0];
}

/**
 * 判断优先条目、魂本档位或魂本分组是否契合指定目标速配方案。
 * @param itemId 条目 ID 或常驻魂本分组 ID。
 * @param goalId 当前选中的目标速配标识。
 * @param presets 目标方案列表。
 * @returns 全览模式恒为 true；其他模式按方案匹配列表判定。
 */
export function isDropRateItemMatched(
  itemId: string,
  goalId: DropRateGoalId,
  presets: readonly DropRateGoalPreset[] = DROP_RATE_GOAL_PRESETS,
): boolean {
  if (goalId === 'all') return true;
  const preset = getDropRateGoalPreset(goalId, presets);
  return (
    preset.matchedPriorityIds.includes(itemId) ||
    preset.matchedDungeonIds.includes(itemId) ||
    preset.matchedDungeonGroupIds.some((groupId) => groupId === itemId)
  );
}

/** 计算界面三态匹配标记（全览中性、契合高亮、未命中弱化）。@param itemId 条目或分组 ID。@param goalId 目标标识。@param presets 方案列表。@returns 三态标记。 */
export function getDropRateMatchState(
  itemId: string,
  goalId: DropRateGoalId,
  presets: readonly DropRateGoalPreset[] = DROP_RATE_GOAL_PRESETS,
): DropRateMatchState {
  if (goalId === 'all') return 'neutral';
  return isDropRateItemMatched(itemId, goalId, presets) ? 'recommended' : 'muted';
}

/** 根据当前指标口径格式化主数值、单位与副对照文本。@param item 含双口径文案的条目。@param mode 当前指标切换口径。@returns 主副指标展示对象。 */
export function formatDropRateMetric(
  item: DropRateMetricFields,
  mode: DropRateMetricMode,
): FormattedDropRateMetric {
  if (item.isPending) {
    return { primaryValue: '待核实', primaryUnit: '', secondaryText: '无可靠公开均值' };
  }
  if (mode === 'per100') {
    const costPrefix = qualifiedMetricPrefix.test(item.staminaPerSixLabel) ? '' : '约 ';
    const costSuffix = item.staminaPerSixLabel.endsWith('体') ? '/个' : ' 体/个';
    return {
      primaryValue: item.per100Label,
      primaryUnit: '六星/100体',
      secondaryText: `${costPrefix}${item.staminaPerSixLabel}${costSuffix}`,
    };
  }
  const ratePrefix = qualifiedMetricPrefix.test(item.per100Label) ? '' : '约 ';
  return {
    primaryValue: item.staminaPerSixLabel,
    primaryUnit: '体/六星',
    secondaryText: `${ratePrefix}${item.per100Label} / 100体`,
  };
}

/** 计算常驻魂本条形图宽度百分比（0–100，越靠右效率越高）。@param item 魂本单档条目。@param mode 当前指标口径。@returns 钳位整数百分比。 */
export function getDungeonBarPercent(
  item: Pick<DropRateDungeonItem, 'per100Mid' | 'staminaPerSixMid'>,
  mode: DropRateMetricMode,
): number {
  let effectivePer100 = item.per100Mid;
  if (mode === 'staminaPerSix') {
    effectivePer100 =
      Number.isFinite(item.staminaPerSixMid) && item.staminaPerSixMid > 0
        ? 100 / item.staminaPerSixMid
        : 0;
  }
  if (!Number.isFinite(effectivePer100) || effectivePer100 <= 0) return 0;
  const percent = Math.round((effectivePer100 / DROP_RATE_BENCHMARK_300.chartMaxPer100) * 100);
  return Math.min(100, Math.max(0, percent));
}

/** 计算普通月活 300 基准虚线在条形图中的横向位置百分比。@param mode 当前指标口径。@returns 0–100 整数百分比。 */
export function getBenchmarkBarPercent(mode: DropRateMetricMode): number {
  return getDungeonBarPercent(DROP_RATE_BENCHMARK_300, mode);
}

/** 将 9 档常驻魂本条目聚合为 5 组「有花车 vs 无花车」双轨横评结构。@param items 9 档明细。@param trackMeta 5 组元信息。@returns 双轨分组列表。 */
export function groupDungeonsByTrack(
  items: readonly DropRateDungeonItem[] = PERMANENT_DUNGEON_DROP_RATES,
  trackMeta: readonly DropRateDungeonTrackMeta[] = DUNGEON_TRACK_META,
): readonly DropRateDungeonTrackGroup[] {
  const groups: DropRateDungeonTrackGroup[] = [];
  for (const meta of trackMeta) {
    const groupItems = items.filter((item) => item.groupId === meta.groupId);
    const cartItem = groupItems.find((item) => item.hasCart) ?? null;
    const normalItem = groupItems.find((item) => !item.hasCart);
    if (normalItem) groups.push({ ...meta, cartItem, normalItem });
  }
  return groups;
}
