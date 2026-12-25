/** @file 通用 11 项额外属性可折叠编辑面板 ExtraBonusPanel，消费 @zaiji/ui Collapse/Field/NumberInput/Button。 */
import { memo, useId, useMemo } from "react";
import { Button, Collapse, Field, NumberInput } from "@zaiji/ui";
import "../styles/soul-editors.css";
import {
  EMPTY_SOUL_PANEL_BONUS,
  SOUL_EXTRA_BONUS_FIELDS,
  type SoulExtraBonusField,
  type SoulPanelBonus,
} from "../catalog/soul-metrics.ts";

/** 默认展开说明文案。 */
const DEFAULT_HELP_TEXT =
  "用于不见岳加攻、因幡辉夜姬爆伤、契灵或式神被动加成；套装两件属性与首领固有属性已自动计入，无需重复填写。";

/** ExtraBonusPanel 组件属性。 */
export interface ExtraBonusPanelProps {
  /** 11 项额外属性当前值（百分比项采用内部小数，如 1.2 表示 120%）。 */
  readonly value: SoulPanelBonus;
  /** 修改单项或全部归零回调。 */
  readonly onChange: (next: SoulPanelBonus) => void;
  /** 可选额外属性字段目录；默认使用完整 11 项。 */
  readonly fields?: readonly SoulExtraBonusField[];
  /** 布局模式：standard（标准）或 compact（窄栏紧凑）。 */
  readonly layout?: "standard" | "compact";
  /** 折叠头主标题，默认「额外属性」。 */
  readonly title?: string;
  /** 未填写任何项时的折叠副标，默认「（不见岳 / 因幡 / 契灵加成）」。 */
  readonly emptyHint?: string;
  /** 展开后的说明文案；传 null 时隐藏。 */
  readonly helpText?: string | null;
  /** 一键归零按钮文案，默认「全部归零」。 */
  readonly resetLabel?: string;
  /** 是否默认展开，默认 false。 */
  readonly defaultOpen?: boolean;
  /** 是否整体禁用编辑。 */
  readonly disabled?: boolean;
  /** 额外容器类名。 */
  readonly className?: string;
}

/** 格式化单条非零额外属性为紧凑摘要片段。 */
function formatSummaryChip(field: SoulExtraBonusField, raw: number): string {
  const display = Number((raw * (field.percent ? 100 : 1)).toFixed(2));
  const sign = display > 0 ? "+" : "";
  return `${field.shortLabel}${sign}${display}${field.percent ? "%" : ""}`;
}

/**
 * 渲染默认折叠的 11 项额外属性编辑面板，折叠态实时展示已填项数与前两项摘要。
 * @param props 额外属性对象、更新回调、文案与布局配置。
 * @returns 基于 @zaiji/ui Collapse 的额外属性输入面板。
 */
export const ExtraBonusPanel = memo(function ExtraBonusPanel({
  value,
  onChange,
  fields = SOUL_EXTRA_BONUS_FIELDS,
  layout = "standard",
  title = "额外属性",
  emptyHint = "（不见岳 / 因幡 / 契灵加成）",
  helpText = DEFAULT_HELP_TEXT,
  resetLabel = "全部归零",
  defaultOpen = false,
  disabled = false,
  className = "",
}: ExtraBonusPanelProps) {
  const idPrefix = useId();
  const isCompact = layout === "compact";

  const { activeCount, previewText } = useMemo(() => {
    const active = fields.filter((item) => value[item.key] !== 0);
    const chips = active
      .slice(0, 2)
      .map((item) => formatSummaryChip(item, value[item.key]));
    if (active.length > 2) chips.push(`+${active.length - 2}`);
    return { activeCount: active.length, previewText: chips.join(" · ") };
  }, [fields, value]);

  const summaryExtra =
    activeCount > 0 ? (
      <span className="ebp-summary-meta ebp-summary-meta--active">
        （已填 {activeCount} 项{previewText ? ` · ${previewText}` : ""}）
      </span>
    ) : (
      <span className="ebp-summary-meta">{emptyHint}</span>
    );

  return (
    <div className={`ebp-details ebp-details--${layout} ${className}`.trim()}>
      <Collapse title={title} extra={summaryExtra} defaultOpen={defaultOpen}>
        {helpText && <p className="ebp-help">{helpText}</p>}
        <div className="ebp-grid">
          {fields.map((item) => {
            const factor = item.percent ? 100 : 1;
            const inputId = `${idPrefix}-${item.key}`;
            return (
              <div key={item.key} title={item.hint}>
                <Field
                  htmlFor={inputId}
                  label={item.label}
                  className="ebp-field"
                >
                  <NumberInput
                    id={inputId}
                    ariaLabel={item.label}
                    min={0}
                    allowArbitraryStep
                    showSteppers={false}
                    size={isCompact ? "sm" : "md"}
                    disabled={disabled}
                    placeholder={item.hint}
                    value={Number((value[item.key] * factor).toFixed(6))}
                    onChange={(next) =>
                      onChange({
                        ...value,
                        [item.key]: next === null ? 0 : next / factor,
                      })
                    }
                  />
                </Field>
              </div>
            );
          })}
        </div>
        <div className="ebp-actions">
          <Button
            variant="secondary"
            size={isCompact ? "xs" : "sm"}
            disabled={disabled}
            onClick={() => onChange({ ...EMPTY_SOUL_PANEL_BONUS })}
          >
            {resetLabel}
          </Button>
        </div>
      </Collapse>
    </div>
  );
});
