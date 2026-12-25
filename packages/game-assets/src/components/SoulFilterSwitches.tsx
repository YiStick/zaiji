/** @file 阴阳师游戏标准御魂筛选开关组 SoulFilterSwitches（六星/+15/未装备/可选排除预设占用）。 */
import { memo } from "react";
import { Checkbox } from "@zaiji/ui";
import "../styles/soul-workbench-controls.css";

/** SoulFilterSwitches 组件属性。 */
export interface SoulFilterSwitchesProps {
  /** 是否仅使用六星御魂及切换回调。 */
  readonly sixStarOnly: boolean;
  readonly onSixStarOnlyChange: (value: boolean) => void;
  /** 是否仅使用强化 +15 御魂及切换回调。 */
  readonly maxLevel: boolean;
  readonly onMaxLevelChange: (value: boolean) => void;
  /** 是否仅使用未装备御魂及切换回调。 */
  readonly unequippedOnly: boolean;
  readonly onUnequippedOnlyChange: (value: boolean) => void;
  /** 可选：是否排除预设/方案占用御魂及切换回调（不传回调时隐藏第 4 项）。 */
  readonly excludePresets?: boolean;
  readonly onExcludePresetsChange?: (value: boolean) => void;
  /** 开启排除预设占用时识别出的已占用御魂数量。 */
  readonly occupiedCount?: number;
  /** 网格列数（2、3 或 4），默认 2 列。 */
  readonly columns?: 2 | 3 | 4;
  /** 无障碍分组标签，默认「游戏标准筛选开关」。 */
  readonly ariaLabel?: string;
  /** 是否整体禁用。 */
  readonly disabled?: boolean;
  /** 附加容器类名。 */
  readonly className?: string;
}

/**
 * 渲染阴阳师御魂计算通用的游戏标准筛选开关组。
 * @param props 各筛选布尔状态、切换回调与列数配置。
 * @returns 基于 @zaiji/ui Checkbox 的筛选开关网格。
 */
export const SoulFilterSwitches = memo(function SoulFilterSwitches({
  sixStarOnly,
  onSixStarOnlyChange,
  maxLevel,
  onMaxLevelChange,
  unequippedOnly,
  onUnequippedOnlyChange,
  excludePresets = false,
  onExcludePresetsChange,
  occupiedCount = 0,
  columns = 2,
  ariaLabel = "游戏标准筛选开关",
  disabled = false,
  className = "",
}: SoulFilterSwitchesProps) {
  const rootClass = className ? `sfs-grid ${className}` : "sfs-grid";
  const excludeLabel =
    excludePresets && occupiedCount > 0
      ? `排除预设占用 (${occupiedCount})`
      : "排除预设占用";

  return (
    <div
      className={rootClass}
      data-columns={String(columns)}
      role="group"
      aria-label={ariaLabel}
    >
      <Checkbox
        className="sfs-item"
        checked={sixStarOnly}
        disabled={disabled}
        onChange={onSixStarOnlyChange}
        label="仅六星"
      />
      <Checkbox
        className="sfs-item"
        checked={maxLevel}
        disabled={disabled}
        onChange={onMaxLevelChange}
        label="仅强化 +15"
      />
      <Checkbox
        className="sfs-item"
        checked={unequippedOnly}
        disabled={disabled}
        onChange={onUnequippedOnlyChange}
        label="仅未装备"
      />
      {onExcludePresetsChange && (
        <Checkbox
          className="sfs-item"
          checked={excludePresets}
          disabled={disabled}
          onChange={onExcludePresetsChange}
          label={excludeLabel}
        />
      )}
    </div>
  );
});
