/** @file 动态面板与组合指标上下限编辑器 DynamicStatBoundsEditor，100% 消费 @zaiji/ui 原语。 */
import { memo } from "react";
import { Button } from "@zaiji/ui";
import "../styles/soul-editors.css";
import {
  SOUL_ALL_CONSTRAINT_METRICS,
  SOUL_BOUND_SHORTCUTS,
  type SoulBoundMetricOption,
  type SoulBoundRule,
  type SoulBoundShortcut,
  type SoulMetricKey,
} from "../catalog/soul-metrics.ts";
import { DynamicStatBoundRow } from "./dynamic-stat-bound-row.tsx";

/** 默认填写说明文案。 */
const DEFAULT_HELP_TEXT =
  "上下限留空表示单边或不限；百分比按游戏显示单位填写（如 100 表示 100%）。";

/** DynamicStatBoundsEditor 组件属性。 */
export interface DynamicStatBoundsEditorProps {
  /** 当前已配置的面板上下限规则列表（百分比项采用内部小数，1 表示 100%）。 */
  readonly rules: readonly SoulBoundRule[];
  /** 规则列表更新回调。 */
  readonly onChange: (next: SoulBoundRule[]) => void;
  /** 可选属性目录；默认提供全部 15 项指标。 */
  readonly availableMetrics?: readonly SoulBoundMetricOption[];
  /** 快捷下限预设映射表；默认使用全局快捷预设。 */
  readonly shortcuts?: Readonly<
    Partial<Record<SoulMetricKey, SoulBoundShortcut>>
  >;
  /** 布局模式：standard 为横排，compact 为窄栏紧凑双行卡片。 */
  readonly layout?: "standard" | "compact";
  /** 顶部说明文案；传 null 时隐藏。 */
  readonly helpText?: string | null;
  /** 新增按钮文案，默认「＋ 添加属性限制」。 */
  readonly addLabel?: string;
  /** 是否整体禁用编辑。 */
  readonly disabled?: boolean;
  /** 额外容器类名。 */
  readonly className?: string;
}

/**
 * 渲染动态面板上下限编辑器，支持增删、快捷下限、清除范围及标准/紧凑双布局。
 * @param props 规则列表、变更回调、可选属性目录及布局模式。
 * @returns 上下限编辑区块。
 */
export const DynamicStatBoundsEditor = memo(function DynamicStatBoundsEditor({
  rules,
  onChange,
  availableMetrics = SOUL_ALL_CONSTRAINT_METRICS,
  shortcuts = SOUL_BOUND_SHORTCUTS,
  layout = "standard",
  helpText = DEFAULT_HELP_TEXT,
  addLabel = "＋ 添加属性限制",
  disabled = false,
  className = "",
}: DynamicStatBoundsEditorProps) {
  const used = new Set(rules.map((rule) => rule.metric));
  const nextMetric = availableMetrics.find((item) => !used.has(item.key));

  const updateRule = (index: number, patch: Partial<SoulBoundRule>): void => {
    onChange(
      rules.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );
  };

  const removeRule = (index: number): void => {
    onChange(rules.filter((_, i) => i !== index));
  };

  return (
    <div className={`sbe-root sbe-root--${layout} ${className}`.trim()}>
      {helpText && <p className="sbe-help">{helpText}</p>}
      {rules.map((rule, index) => (
        <DynamicStatBoundRow
          key={rule.metric}
          rule={rule}
          index={index}
          availableMetrics={availableMetrics}
          usedMetrics={used}
          shortcut={shortcuts[rule.metric]}
          layout={layout}
          disabled={disabled}
          onUpdate={updateRule}
          onRemove={removeRule}
        />
      ))}
      <Button
        variant="secondary"
        size={layout === "compact" ? "xs" : "sm"}
        className="sbe-add-btn"
        disabled={disabled || !nextMetric}
        onClick={() => {
          if (nextMetric) {
            onChange([
              ...rules,
              { metric: nextMetric.key, min: null, max: null },
            ]);
          }
        }}
      >
        {addLabel}
      </Button>
    </div>
  );
});
