/** @file 多开窗口大小、显示器选择和排列设置（统一交互版 MonitorLayoutCanvas 与顺向控制区）。 */
import { useMemo, useState } from 'react';
import { Button, Checkbox, SectionHeader } from '@zaiji/ui';
import { usePureMode } from '../hooks/usePureMode';
import type { useWindowGeometries } from '../hooks/useWindowGeometries';
import type { useWindowLayout } from '../hooks/useWindowLayout';
import { useWindowLayoutActions } from '../hooks/useWindowLayoutActions';
import { buildRecommendedPresets } from '../model/grid-quick-presets';
import { partitionMonitorGeometries, summarizeSizeDrift } from '../model/layout-view';
import {
  estimateMonitorFrame,
  framedProfiles,
  windowFrameHints,
  ZERO_WINDOW_FRAME,
} from '../model/window-frames';
import type { WindowProfile } from '../model/window-types';
import { LayoutControls } from './LayoutControls';
import { LayoutPreview } from './LayoutPreview';
import { LayoutPreviewEditor } from './LayoutPreviewEditor';
import { MonitorSelect } from './MonitorSelect';

/** WindowLayout 的输入与交互契约。 */
interface WindowLayoutProps {
  /** 启动时固定布局，禁止表单和拖动写入另一份计划。 */ launching?: boolean;
  /** 当前活动方案标识，切换方案时自动切回计划预览。 */ presetId?: string;
  /** 正在运行的实例。 */ windows: WindowProfile[];
  /** 包含尚未启动窗口的完整配置，用于排列预览。 */ profiles: WindowProfile[];
  /** 窗口卡片及布局面板共用的控制器。 */ controller: ReturnType<typeof useWindowLayout>;
  /** 页面统一轮询的运行中窗口实测几何与边框缓存。 */ geometryState: ReturnType<
    typeof useWindowGeometries
  >;
  /** 批量保存参与排列窗口的相对坐标。 */ onPositions: (
    positions: Array<{ id: string; x: number; y: number }>,
  ) => void;
  /** 可选拖拽 ⤡ 缩放手柄更新单个窗口客户区宽高的回调。 */ onResizeWindow?: (
    id: string,
    width: number,
    height: number,
  ) => void;
  /** 拖拽缩放时是否锁定 16:9 比例。 */ fixedRatio?: boolean;
  /** 将当前自适应网格尺寸写回勾选窗口设定。 */ onSyncAutofitSizes?: () => void;
  /** 当前在排列预览中前置高亮的窗口标识及切换回调。 */
  focusedWindowId?: string | null;
  onFocusWindow?: (id: string) => void;
}

/** 显示显示器交互画布、顺向排列设置并对当前运行的实例应用。 */
export function WindowLayout({
  windows,
  profiles,
  controller,
  geometryState,
  onPositions,
  onResizeWindow,
  onSyncAutofitSizes,
  fixedRatio = false,
  launching = false,
  presetId,
  focusedWindowId = null,
  onFocusWindow,
}: WindowLayoutProps) {
  const { layout, setLayout, message, arrange, screens } = controller;
  const busy = controller.busy || launching;
  const [expanded, setExpanded] = useState(false);
  const { geometries, geometryError, frames } = geometryState;
  const monitorId = screens.monitor?.id;
  const { sameScreen, otherScreens } = partitionMonitorGeometries(geometries, monitorId);
  const selectedWindows = windows.filter((window) =>
    profiles.some((profile) => profile.id === window.id && profile.selected),
  );
  const { pureMode } = usePureMode();
  const previewProfiles = framedProfiles(
    profiles,
    pureMode ? {} : windowFrameHints(profiles, frames, monitorId),
    geometries,
    pureMode ? ZERO_WINDOW_FRAME : estimateMonitorFrame(screens.monitor ?? undefined),
  );
  const { differenceCount, correctableDrift } = summarizeSizeDrift(selectedWindows, geometries);
  const {
    showActual,
    setShowActual,
    activePresetId,
    setCustomPositions,
    handleQuickPreset,
    handlePlanEdit,
  } = useWindowLayoutActions({
    presetId,
    busy,
    profiles,
    previewProfiles,
    windows,
    sameScreen,
    controller,
    onPositions,
  });

  const recommendedPresets = useMemo(
    () => buildRecommendedPresets(screens.monitor),
    [screens.monitor],
  );

  /** 构建统一交互画布：侧栏紧凑展示，放大编辑开启完整角标、前置条与 ⤡ 缩放手柄。 */
  function renderPreview(expandedView = false) {
    return (
      <LayoutPreview
        profiles={previewProfiles}
        layout={layout}
        monitor={screens.monitor}
        geometries={geometries}
        showActual={showActual}
        disabled={busy}
        compact={!expandedView}
        focusedWindowId={focusedWindowId}
        showWindowPicker={expandedView}
        layoutPresets={recommendedPresets}
        activePresetId={activePresetId}
        onSelectPreset={handleQuickPreset}
        onFocusWindow={onFocusWindow}
        runningIds={windows.map((window) => window.id)}
        onMove={(id, x, y) => setCustomPositions({ id, x, y })}
        onResizeWindow={expandedView ? onResizeWindow : undefined}
        fixedRatio={fixedRatio}
        headerActions={
          !expandedView ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={!screens.monitor}
              onClick={() => setExpanded(true)}
            >
              放大编辑
            </Button>
          ) : undefined
        }
      />
    );
  }

  return (
    <section className="panel multi-panel multi-layout-panel" aria-label="窗口排列">
      <SectionHeader
        title="窗口排列"
        actions={
          <span className="multi-state">
            {windows.length ? '运行中实时同步' : '启动后自动应用'}
          </span>
        }
      />
      <MonitorSelect screens={screens} disabled={busy} />
      {screens.monitorError && <p role="status">{screens.monitorError}</p>}
      {geometryError && <p role="status">{geometryError}</p>}
      {windows.length > 0 && (
        <Checkbox
          className="multi-selection"
          label="显示游戏实际位置"
          checked={showActual}
          onChange={setShowActual}
        />
      )}
      {otherScreens > 0 && (
        <p role="status">另有 {otherScreens} 个运行窗口位于其他显示器，可切换目标显示器查看。</p>
      )}
      {differenceCount > 0 && (
        <p className="multi-layout-note" role="status">
          {differenceCount} 个窗口的实测尺寸与设定不同。
          {correctableDrift && '点击「排列勾选窗口」可校正 1 像素偏差。'}
        </p>
      )}
      {renderPreview(false)}
      {expanded && (
        <LayoutPreviewEditor onClose={() => setExpanded(false)}>
          {renderPreview(true)}
        </LayoutPreviewEditor>
      )}
      <LayoutControls
        layout={layout}
        busy={busy}
        setLayout={setLayout}
        setCustomPositions={setCustomPositions}
        onPlanEdit={handlePlanEdit}
        onSyncAutofitSizes={onSyncAutofitSizes}
      />
      <Button
        variant="primary"
        className="multi-arrange"
        disabled={busy || selectedWindows.length === 0 || !screens.monitor}
        onClick={() => {
          void arrange(selectedWindows, profiles);
        }}
      >
        排列勾选窗口
      </Button>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
