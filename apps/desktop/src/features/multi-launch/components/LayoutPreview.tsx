/** @file 基于 @zaiji/game-assets 交互版 MonitorLayoutCanvas 的多开排列预览与放大编辑器画布。 */
import { useMemo, type ReactNode } from 'react';
import { MonitorLayoutCanvas, type MonitorLayoutPreset } from '@zaiji/game-assets';
import { resolveGridOptions } from '../model/grid-preview';
import type { Geometry, LayoutMonitor, LayoutSettings } from '../model/layout-types';
import { resolveCanvasWorkArea } from '../model/monitor-canvas-tiles';
import {
  buildActualOutlines,
  hasPreviewOverflow,
  toPreviewTiles,
} from '../model/preview-canvas-helpers';
import { snapWindow } from '../model/snap-window';
import { previewWindows } from '../model/window-preview';
import type { WindowProfile } from '../model/window-types';

export { previewWindows } from '../model/window-preview';

/** LayoutPreview 的输入与交互契约。 */
interface LayoutPreviewProps {
  /** 全部窗口配置。 */ profiles: WindowProfile[];
  /** 当前排列参数。 */ layout: LayoutSettings;
  /** 当前选择的显示器，缺失时不绘制猜测尺寸。 */ monitor: LayoutMonitor | null;
  /** 当前运行窗口的实测位置和尺寸。 */ geometries: Record<string, Geometry>;
  /** 当前运行中的窗口标识。 */ runningIds: string[];
  /** 默认由面板选择实时位置视图，关闭后编辑原有排列方案。 */ showActual?: boolean;
  /** 原生移动尚未收尾时不接受下一次拖动。 */ disabled?: boolean;
  /** 是否使用紧凑模式（侧栏紧凑，放大编辑弹框完整展示 X,Y/W×H 与 ⤡ 手柄）。 */ compact?: boolean;
  /** 当前前置高亮窗口标识。 */ focusedWindowId?: string | null;
  /** 是否展示快速前置切换条（放大编辑弹框中用于兜底选中被遮挡窗口）。 */ showWindowPicker?: boolean;
  /** 顶栏快捷版式胶囊列表（图三风格）。 */ layoutPresets?: readonly MonitorLayoutPreset[];
  /** 当前激活的快捷版式标识。 */ activePresetId?: string | null;
  /** 点击快捷版式胶囊回调。 */ onSelectPreset?: (presetId: string) => void;
  /** 点击或开始拖拽预览窗口时将其设为前置窗口。 */ onFocusWindow?: (id: string) => void;
  /** 提交拖动后的坐标，并切换到自定义排列。 */ onMove: (id: string, x: number, y: number) => void;
  /** 可选拖拽右下角 ⤡ 手柄调整单个窗口客户区宽高回调。 */ onResizeWindow?: (
    id: string,
    width: number,
    height: number,
  ) => void;
  /** 缩放时是否锁定 16:9 画面比例。 */ fixedRatio?: boolean;
  /** 可选收拢在画布顶部右侧的扩展按钮（如「放大编辑」）。 */ headerActions?: ReactNode;
}

/** 渲染统一的多开交互显示器画布（支持真实比例、任务栏避让区、网格底纹、拖拽吸附与 ⤡ 缩放）。 */
export function LayoutPreview({
  profiles,
  layout,
  monitor,
  geometries,
  runningIds,
  onMove,
  onResizeWindow,
  fixedRatio = false,
  headerActions,
  focusedWindowId = null,
  showWindowPicker = false,
  layoutPresets,
  activePresetId,
  onSelectPreset,
  onFocusWindow,
  showActual = false,
  disabled = false,
  compact = true,
}: LayoutPreviewProps) {
  const work = monitor;
  const windows = useMemo(
    () => previewWindows(profiles, layout, work ?? undefined, showActual ? geometries : undefined),
    [geometries, layout, profiles, showActual, work],
  );
  const tiles = useMemo(() => toPreviewTiles(windows, runningIds), [runningIds, windows]);
  const actualOutlines = useMemo(
    () => (showActual ? [] : buildActualOutlines(windows, geometries, work)),
    [geometries, showActual, windows, work],
  );
  const workArea = useMemo(() => resolveCanvasWorkArea(work), [work]);
  const opts = resolveGridOptions(layout);
  const guideColumns =
    !showActual &&
    layout.mode === 'grid' &&
    (opts.gridStyle === 'columns' || opts.gridStyle === 'autofit') &&
    layout.columns > 1
      ? layout.columns
      : undefined;
  const hasOversizedColumn = !showActual && windows.some((item) => item.oversizedColumn);
  const hasTooSmallCell = !showActual && windows.some((item) => item.cellTooSmall);
  const overflow = hasPreviewOverflow(windows, layout, work, showActual);

  const footerHint = onResizeWindow
    ? '按住小窗口拖拽排布（自动吸附边界、不压任务栏）；拖动右下角 ⤡ 手柄可单独调整该窗口宽高。'
    : showActual && Object.keys(geometries).length
      ? '拖动窗口可调整实际位置，松手后自动吸附；虚线为实测窗口位置。'
      : '拖动窗口可预设位置（自动吸附边界）；虚线为实测窗口，点「放大编辑」可拖拽缩放宽高。';

  return (
    <div className="multi-preview">
      {work ? (
        <MonitorLayoutCanvas
          className={compact ? 'multi-preview-canvas is-compact' : 'multi-preview-canvas'}
          monitorName={work.primary ? '主显示器' : '目标显示器'}
          resolutionText={`工作区 ${work.width}×${work.height}`}
          headerActions={headerActions}
          stageAriaLabel="显示器窗口排列预览"
          tiles={tiles}
          activeTileId={focusedWindowId ?? undefined}
          compact={compact}
          showBezel
          showSelectedInfo
          disabled={disabled}
          showTilePicker={showWindowPicker}
          layoutPresets={layoutPresets}
          activePresetId={activePresetId}
          onSelectPreset={onSelectPreset}
          guideColumns={guideColumns}
          actualOutlines={actualOutlines}
          screenWidth={work.screen_width}
          screenHeight={work.screen_height}
          workArea={workArea}
          gap={layout.mode === 'grid' ? layout.gap : undefined}
          footerHint={footerHint}
          onSelectTile={onFocusWindow}
          onMoveTile={onMove}
          onResizeTile={
            onResizeWindow
              ? (id, outerW, outerH) => {
                  const target = windows.find((item) => item.id === id);
                  if (!target) return;
                  const extraW = Math.max(0, target.width - (target.clientWidth ?? target.width));
                  const extraH = Math.max(
                    0,
                    target.height - (target.clientHeight ?? target.height),
                  );
                  const nextW = Math.max(320, Math.min(7680, Math.round(outerW - extraW)));
                  const nextH = Math.max(200, Math.min(4320, Math.round(outerH - extraH)));
                  onResizeWindow(id, nextW, nextH);
                }
              : undefined
          }
          resizeAspectRatio={fixedRatio ? 16 / 9 : undefined}
          snapMove={(id, rawX, rawY) => {
            const target = windows.find((item) => item.id === id);
            if (!target) return { x: Math.round(rawX), y: Math.round(rawY) };
            const others = windows.filter((item) => item.id !== id);
            return snapWindow(
              {
                x: Math.round(rawX),
                y: Math.round(rawY),
                width: target.width,
                height: target.height,
                borderLeft: target.borderLeft,
                borderRight: target.borderRight,
                borderTop: target.borderTop,
                borderBottom: target.borderBottom,
              },
              others,
              work,
              40,
              40,
            );
          }}
        />
      ) : (
        <p>请选择可用显示器。</p>
      )}
      {hasTooSmallCell && (
        <p role="status">
          当前目标显示器单元格不足 320 × 200，请减少同屏窗口数、调整列数或切换更大显示器。
        </p>
      )}
      {hasOversizedColumn && (
        <p role="status">
          窗口宽度大于单列均分宽度，相邻列会局部重叠；可切换「自适应网格」、减少列数或调小窗口尺寸。
        </p>
      )}
      {windows.some((item) => item.conflict) && (
        <p role="status">当前尺寸无法贴齐同排接缝，请调整窗口尺寸或位置。</p>
      )}
      {overflow && <p role="status">有窗口超出工作区，请调整尺寸或列数。</p>}
    </div>
  );
}
