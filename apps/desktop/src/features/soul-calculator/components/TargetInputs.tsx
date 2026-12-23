/** @file 御魂计算器属性上下限输入壳，直接复用共享 StatBoundsEditor 并保持既有默认 8 项限制契约。 */
import { memo } from 'react';
import { StatBoundsEditor } from '@zaiji/game-assets';
import { constraintMetrics } from '../model/config';
import type { MetricDefinition } from '../model/config';
import { constraintShortcuts } from '../model/constraint-shortcuts';
import type { Constraint } from '../model/search-types';

/** TargetInputs 的输入与交互契约。 */
interface TargetInputsProps {
  /** 面板范围与更新函数。 */
  readonly rules: Constraint[];
  readonly setRules: (value: Constraint[]) => void;
  /** 可选扩展限制指标列表；默认使用 8 项基础面板兼容现有单测。 */
  readonly availableMetrics?: readonly MetricDefinition[];
}

/**
 * 编辑属性限制区间，支持双边与单边上下限。
 * @param props 当前限制规则列表、更新回调与可选指标目录。
 * @returns 复用共享编辑器的标准横排属性限制区。
 */
export const TargetInputs = memo(function TargetInputs({
  rules,
  setRules,
  availableMetrics = constraintMetrics,
}: TargetInputsProps) {
  return (
    <StatBoundsEditor
      rules={rules}
      onChange={setRules}
      availableMetrics={availableMetrics}
      shortcuts={constraintShortcuts}
      layout="standard"
    />
  );
});
