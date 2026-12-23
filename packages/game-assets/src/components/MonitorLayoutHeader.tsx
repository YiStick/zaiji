/** @file MonitorLayoutCanvas 顶部栏：显示器标题、分辨率、右侧扩展操作、快捷版式胶囊（图三风格）及选中窗口坐标摘要。 */
import type { ReactNode } from "react";
import type {
  MonitorLayoutPreset,
  WindowTileRect,
} from "./monitor-layout-types.ts";

/** MonitorLayoutHeader 属性。 */
export interface MonitorLayoutHeaderProps {
  /** 显示器名称标题。 */
  readonly monitorName: string;
  /** 分辨率与工作区摘要。 */
  readonly resolutionText: string;
  /** 可选任务栏避让方向与像素摘要（窄侧栏保留带隐藏带内文字时仍清晰可读）。 */
  readonly reservedSummary?: string;
  /** 可选顶部右侧扩展操作节点（如「放大编辑」按钮）。 */
  readonly headerActions?: ReactNode;
  /** 可选图三风格快捷版式胶囊列表。 */
  readonly layoutPresets?: readonly MonitorLayoutPreset[];
  /** 当前激活版式标识。 */
  readonly activePresetId?: string | null;
  /** 点击版式胶囊回调。 */
  readonly onSelectPreset?: (presetId: string) => void;
  /** 是否禁用胶囊点击。 */
  readonly disabled: boolean;
  /** 是否显示选中窗口实时坐标与尺寸。 */
  readonly showSelectedInfo: boolean;
  /** 当前选中的窗口数据。 */
  readonly selectedTile?: WindowTileRect;
}

/** 渲染画布顶部标题、右侧扩展操作、快捷版式胶囊条与当前选中窗口坐标摘要。 */
export function MonitorLayoutHeader({
  monitorName,
  resolutionText,
  reservedSummary,
  headerActions,
  layoutPresets,
  activePresetId,
  onSelectPreset,
  disabled,
  showSelectedInfo,
  selectedTile,
}: MonitorLayoutHeaderProps) {
  return (
    <>
      <div
        className={
          headerActions ? "z-monitor-header has-actions" : "z-monitor-header"
        }
      >
        <div className="z-monitor-header-top">
          <div className="z-monitor-header-meta">
            <span className="z-monitor-name">{monitorName}</span>
            <span className="z-monitor-resolution z-num">{resolutionText}</span>
            {reservedSummary && (
              <span
                className="z-monitor-reserved-summary z-num"
                data-reserved-summary="true"
              >
                {reservedSummary}
              </span>
            )}
          </div>
          {headerActions && (
            <div className="z-monitor-header-actions">{headerActions}</div>
          )}
        </div>
        {layoutPresets && layoutPresets.length > 0 && (
          <div className="z-monitor-presets" role="group" aria-label="快捷版式">
            {layoutPresets.map((preset) => {
              const active = preset.id === activePresetId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={disabled}
                  title={preset.title}
                  aria-pressed={active}
                  data-mon-layout={preset.id}
                  className="z-monitor-preset-pill z-focusable"
                  data-active={active ? "true" : "false"}
                  onClick={() => onSelectPreset?.(preset.id)}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {showSelectedInfo && selectedTile && selectedTile.x !== undefined && (
        <div className="z-monitor-selected-bar z-num" data-selected-info="true">
          <span>
            选中 <strong>{selectedTile.label}</strong>
          </span>
          <span>
            X:{Math.round(selectedTile.x)} Y:{Math.round(selectedTile.y ?? 0)} ·{" "}
            {Math.round(selectedTile.clientWidth ?? selectedTile.width ?? 0)}×
            {Math.round(selectedTile.clientHeight ?? selectedTile.height ?? 0)}
          </span>
        </div>
      )}
    </>
  );
}
