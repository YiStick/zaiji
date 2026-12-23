/** @file 属性范围的快捷下限，复用公共御魂指标目录。 */
import { SOUL_BOUND_SHORTCUTS } from '../../../shared/model/soul-metric-catalog';
import type { Metric } from './search';

/** 每项快捷下限以计算器内部单位保存，百分比 100% 对应 1。 */
export const constraintShortcuts: Partial<Record<Metric, { label: string; min: number }>> =
  SOUL_BOUND_SHORTCUTS;
