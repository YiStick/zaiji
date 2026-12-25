/** @file 套装/首领对怪增伤口径开关与狂骨鬼火输入组件，消费 @zaiji/ui Checkbox 与 NumberInput。 */
import { memo, useId } from "react";
import { Checkbox, NumberInput } from "@zaiji/ui";
import "../styles/soul-editors.css";
import type { SoulDamageBonusMode } from "../catalog/soul-metrics.ts";

/** 默认对怪增伤连乘说明文案。 */
const DEFAULT_NOTE =
  "连乘破势(×1.4)、心眼(×1.5)、海月/隐念(×1.4)、鸣屋(×1.45)、恶楼(×1.8)、狂骨与荒骷髅(×1.1)。";

/** 增伤口径开关 + 狂骨鬼火模式属性契约。 */
export interface DamageBonusToggleProps {
  /** 当前增伤口径：纯面板（panel）或计入套装/首领对怪增伤（with-set-bonus）。 */
  readonly mode: SoulDamageBonusMode;
  /** 切换增伤口径回调。 */
  readonly onModeChange: (next: SoulDamageBonusMode) => void;
  /** 狂骨计算鬼火数（0~8 火）。 */
  readonly kyokotsuOrbs: number;
  /** 修改狂骨鬼火数回调（内部自动钳位至 0~8 整数）。 */
  readonly onKyokotsuOrbsChange: (next: number) => void;
  /** 布局模式：standard（标准）或 compact（窄栏紧凑）。 */
  readonly layout?: "standard" | "compact";
  /** 开关展示文案，默认「计入套装/首领对怪增伤」。 */
  readonly toggleLabel?: string;
  /** 鬼火输入框标签，默认「狂骨计算鬼火数（0–8 火，每火 +8%）」。 */
  readonly orbsLabel?: string;
  /** 增伤系数说明文案；传 null 时隐藏。 */
  readonly note?: string | null;
  /** 是否整体禁用编辑。 */
  readonly disabled?: boolean;
  /** 额外容器类名。 */
  readonly className?: string;
}

/** 将鬼火数规范化为 0~8 整数。 */
function clampKyokotsuOrbs(raw: number | null): number {
  if (raw === null || !Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(8, Math.round(raw)));
}

/**
 * 渲染套装/首领对怪增伤开关与按需展开的狂骨鬼火输入控件。
 * @param props 增伤口径、鬼火数、变更回调及布局配置。
 * @returns 增伤口径控制区块。
 */
export const DamageBonusToggleFields = memo(function DamageBonusToggleFields({
  mode,
  onModeChange,
  kyokotsuOrbs,
  onKyokotsuOrbsChange,
  layout = "standard",
  toggleLabel = "计入套装/首领对怪增伤",
  orbsLabel = "狂骨计算鬼火数（0–8 火，每火 +8%）",
  note = DEFAULT_NOTE,
  disabled = false,
  className = "",
}: DamageBonusToggleProps) {
  const orbsId = useId();
  const enabled = mode === "with-set-bonus";
  const isCompact = layout === "compact";

  return (
    <div className={`dbf-root dbf-root--${layout} ${className}`.trim()}>
      <Checkbox
        className="dbf-toggle"
        checked={enabled}
        disabled={disabled}
        label={toggleLabel}
        onChange={(checked) =>
          onModeChange(checked ? "with-set-bonus" : "panel")
        }
      />
      {enabled && (
        <div className="dbf-orbs-box">
          <div className="dbf-orbs-field">
            <label htmlFor={orbsId}>{orbsLabel}</label>
            <NumberInput
              id={orbsId}
              ariaLabel={orbsLabel}
              min={0}
              max={8}
              step={1}
              precision={0}
              size={isCompact ? "sm" : "md"}
              showSteppers={false}
              disabled={disabled}
              value={kyokotsuOrbs}
              onChange={(next) => onKyokotsuOrbsChange(clampKyokotsuOrbs(next))}
            />
          </div>
          {note && <p className="dbf-note">{note}</p>}
        </div>
      )}
    </div>
  );
});
