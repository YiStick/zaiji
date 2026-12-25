/** @file 计算顶栏上次结果参照胶囊摘要（同时支持单式神精算与整队联合配装模式）。 */
import { metrics } from './config';
import type { CachedCalculation } from './result-cache';
import type { TeamSearchOutcome } from './team-search';

/** 计算器工作模式：单式神精算或整队联合配装。 */
export type CalculatorMode = 'single' | 'team';

/** 顶栏上次结果摘要胶囊入参。 */
export interface TopbarResultSummary {
  /** 式神或阵容标签。 */
  readonly label: string;
  /** 核心最优值或状态文案。 */
  readonly metricText?: string;
  /** 表单条件是否已变更。 */
  readonly stale?: boolean;
  /** 是否仍在后台计算中。 */
  readonly busy?: boolean;
  /** 重开弹框按钮文案。 */
  readonly actionLabel: string;
}

/** 顶栏摘要构造入参。 */
export interface BuildTopbarSummaryInput {
  /** 当前计算器模式。 */
  readonly mode: CalculatorMode;
  /** 单式神缓存结果、忙碌态、条件变更标记与当前选中式神名。 */
  readonly singleLast: CachedCalculation | null;
  readonly singleBusy: boolean;
  readonly singleChanged: boolean;
  readonly singleHeroName: string;
  /** 整队结果、忙碌态与阵容标题。 */
  readonly teamOutcome: TeamSearchOutcome | null;
  readonly teamBusy: boolean;
  readonly teamTitle: string;
  /** 全局数字格式化函数。 */
  readonly formatNumber: (value: number) => string;
}

/**
 * 构造当前模式顶栏结果参照胶囊，无结果且未计算时返回 null。
 * @param input 单人与整队结果及状态快照。
 * @returns 顶栏胶囊描述对象或 null。
 */
export function buildTopbarResultSummary(
  input: BuildTopbarSummaryInput,
): TopbarResultSummary | null {
  if (input.mode === 'single') {
    if (!input.singleLast && !input.singleBusy) return null;
    const last = input.singleLast;
    if (!last) {
      return {
        label: input.singleHeroName || '单式神精算',
        busy: true,
        actionLabel: '查看计算进度',
      };
    }
    const def = metrics.find((item) => item.key === last.metric);
    const top = last.outcome.results?.[0] ?? last.outcome.result;
    const factor = def?.percent ? 100 : 1;
    const metricText = top
      ? `${def?.name ?? '目标'} ${input.formatNumber(top.value * factor)}${def?.percent ? '%' : ''}`
      : '暂无达标方案';
    return {
      label: last.heroLabel,
      metricText,
      stale: input.singleChanged,
      busy: input.singleBusy,
      actionLabel: input.singleBusy ? '查看计算进度' : '查看上次结果',
    };
  }

  if (!input.teamOutcome && !input.teamBusy) return null;
  if (!input.teamOutcome) {
    return { label: input.teamTitle, busy: true, actionLabel: '查看计算进度' };
  }
  const assigned = input.teamOutcome.allocation.selected.length;
  const uniqueCount = new Set(input.teamOutcome.allocation.selected.flatMap((item) => item.uids))
    .size;
  return {
    label: input.teamTitle,
    metricText: assigned > 0 ? `零冲突 ${uniqueCount} 件` : '暂未找到解',
    busy: input.teamBusy,
    actionLabel: input.teamBusy ? '查看计算进度' : '查看整队结果',
  };
}
