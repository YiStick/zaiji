/** @file 动态面板上下限编辑器单行控件（消费 @zaiji/ui ChoiceMenu/NumberInput/IconButton/Button）。 */
import {
  Button,
  ChoiceMenu,
  IconButton,
  NumberInput,
  type ChoiceOption,
} from "@zaiji/ui";
import {
  isPercentSoulMetric,
  type SoulBoundMetricOption,
  type SoulBoundRule,
  type SoulBoundShortcut,
  type SoulMetricKey,
} from "../catalog/soul-metrics.ts";

/** DynamicStatBoundRow 组件属性。 */
export interface DynamicStatBoundRowProps {
  /** 当前规则对象。 */
  readonly rule: SoulBoundRule;
  /** 规则在列表中的序号（从 0 开始）。 */
  readonly index: number;
  /** 可选属性目录。 */
  readonly availableMetrics: readonly SoulBoundMetricOption[];
  /** 已占用指标集合，用于禁用重复选择。 */
  readonly usedMetrics: ReadonlySet<SoulMetricKey>;
  /** 当前指标对应的快捷下限预设。 */
  readonly shortcut?: SoulBoundShortcut;
  /** 布局模式。 */
  readonly layout: "standard" | "compact";
  /** 是否禁用编辑。 */
  readonly disabled: boolean;
  /** 单条规则局部更新回调。 */
  readonly onUpdate: (index: number, patch: Partial<SoulBoundRule>) => void;
  /** 删除当前行回调。 */
  readonly onRemove: (index: number) => void;
}

/** 将内部小数或点数换算为显示数值。 */
function toDisplayBound(value: number | null, factor: number): number | null {
  return value === null ? null : Number((value * factor).toFixed(6));
}

/** 将界面输入的显示数值换算回内部口径。 */
function fromDisplayBound(value: number | null, factor: number): number | null {
  return value === null ? null : value / factor;
}

/**
 * 渲染单条动态面板上下限规则行，支持标准横排与窄栏紧凑卡片两种形态。
 * @param props 规则数据、指标目录与增删改回调。
 * @returns 单行上下限编辑节点。
 */
export function DynamicStatBoundRow({
  rule,
  index,
  availableMetrics,
  usedMetrics,
  shortcut,
  layout,
  disabled,
  onUpdate,
  onRemove,
}: DynamicStatBoundRowProps) {
  const controlSize = layout === "compact" ? "sm" : "md";
  const meta = availableMetrics.find((item) => item.key === rule.metric);
  const percent = meta?.percent ?? isPercentSoulMetric(rule.metric);
  const factor = percent ? 100 : 1;
  const unit = percent ? "%" : "点";

  const renderBoundInput = (side: "min" | "max") => (
    <NumberInput
      className={`sbe-input-wrap sbe-${side}`}
      ariaLabel={`限制 ${index + 1} ${side === "min" ? "下限" : "上限"}`}
      placeholder="不限"
      unit={unit}
      size={controlSize}
      showSteppers={false}
      allowArbitraryStep
      disabled={disabled}
      value={toDisplayBound(rule[side], factor)}
      onChange={(val) =>
        onUpdate(index, { [side]: fromDisplayBound(val, factor) })
      }
    />
  );

  const metricOptions: readonly ChoiceOption<SoulMetricKey>[] =
    availableMetrics.map((item) => ({
      value: item.key,
      label: item.name,
      disabled: item.key !== rule.metric && usedMetrics.has(item.key),
    }));

  const metricSelect = (
    <ChoiceMenu
      className="sbe-metric"
      ariaLabel={`限制 ${index + 1} 属性`}
      size={controlSize}
      fullWidth
      disabled={disabled}
      options={metricOptions}
      value={rule.metric}
      onChange={(selected) => {
        if (selected !== rule.metric && usedMetrics.has(selected)) return;
        onUpdate(index, { metric: selected, min: null, max: null });
      }}
    />
  );

  const deleteBtn = (
    <IconButton
      className="sbe-del"
      label={`删除限制 ${index + 1}`}
      variant="secondary"
      size={layout === "compact" ? "xs" : "sm"}
      shape="default"
      disabled={disabled}
      customIcon={<span aria-hidden="true">−</span>}
      onClick={() => onRemove(index)}
    />
  );

  const quickActions = (
    <div className="sbe-quick">
      {shortcut && (
        <Button
          variant="secondary"
          size="xs"
          shape="pill"
          className="sbe-pill-btn"
          disabled={disabled}
          onClick={() => onUpdate(index, { min: shortcut.min })}
        >
          {shortcut.label}
        </Button>
      )}
      <Button
        variant="secondary"
        size="xs"
        shape="pill"
        className="sbe-pill-btn"
        aria-label={`清除限制 ${index + 1} 的范围`}
        disabled={disabled}
        onClick={() => onUpdate(index, { min: null, max: null })}
      >
        清除范围
      </Button>
    </div>
  );

  if (layout === "compact") {
    return (
      <div className="sbe-row sbe-row--compact">
        <div className="sbe-compact-head">
          {metricSelect}
          {deleteBtn}
        </div>
        <div className="sbe-compact-range">
          {renderBoundInput("min")}
          <span className="sbe-sep" aria-hidden="true">
            ~
          </span>
          {renderBoundInput("max")}
        </div>
        {quickActions}
      </div>
    );
  }

  return (
    <div className="sbe-row sbe-row--standard">
      {renderBoundInput("min")}
      <span className="sbe-sep sbe-s1" aria-hidden="true">
        ≤
      </span>
      {metricSelect}
      <span className="sbe-sep sbe-s2" aria-hidden="true">
        ≤
      </span>
      {renderBoundInput("max")}
      {deleteBtn}
      {quickActions}
    </div>
  );
}
