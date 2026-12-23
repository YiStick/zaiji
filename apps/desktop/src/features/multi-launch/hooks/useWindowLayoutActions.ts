/** @file 窗口排列面板交互动作 Hook：封装拖动落位与失败回滚、阴阳师场景快捷网格应用与状态切换。 */
import { useEffect, useRef, useState } from 'react';
import { gridQuickPresetPatch, resolveActiveQuickPreset } from '../model/grid-quick-presets';
import type { Geometry } from '../model/layout-types';
import { clampStoredPosition } from '../model/layout-view';
import { previewWindows } from '../model/window-preview';
import type { WindowProfile } from '../model/window-types';
import type { useWindowLayout } from './useWindowLayout';

/** Hook 入参。 */
interface UseWindowLayoutActionsArgs {
  readonly presetId?: string;
  readonly busy: boolean;
  readonly profiles: WindowProfile[];
  readonly previewProfiles: WindowProfile[];
  readonly windows: WindowProfile[];
  readonly sameScreen: Record<string, Geometry>;
  readonly controller: ReturnType<typeof useWindowLayout>;
  readonly onPositions: (positions: Array<{ id: string; x: number; y: number }>) => void;
}

/** 管理 WindowLayout 的实测预览开关、拖动自定义坐标落位/回滚及快捷网格切换。 */
export function useWindowLayoutActions({
  presetId,
  busy,
  profiles,
  previewProfiles,
  windows,
  sameScreen,
  controller,
  onPositions,
}: UseWindowLayoutActionsArgs) {
  const { layout, setLayout, move, screens } = controller;
  const [showActual, setShowActual] = useState(true);
  const previousPresetId = useRef(presetId);

  useEffect(() => {
    if (previousPresetId.current !== presetId) {
      previousPresetId.current = presetId;
      setShowActual(false);
    }
  }, [presetId]);

  /** 将当前预览转换为自定义位置；拖动运行窗失败时自动回滚模式与坐标。 */
  function setCustomPositions(target?: { id: string; x: number; y: number }): void {
    if (busy) return;
    const previousMode = layout.mode;
    const previousPositions = profiles.map(({ id, x, y }) => ({ id, x, y }));
    const positions = previewWindows(
      previewProfiles,
      layout,
      screens.monitor ?? undefined,
      showActual ? sameScreen : undefined,
    ).map((item) => {
      const point = target?.id === item.id ? target : item;
      return { id: item.id, ...clampStoredPosition(point.x, point.y) };
    });
    onPositions(positions);
    setLayout((previous) => ({ ...previous, mode: 'custom' }));
    if (target && windows.some((window) => window.id === target.id)) {
      void move(
        target.id,
        target.x,
        target.y,
        windows.map((window) => window.id),
      ).then((outcome) => {
        if (!outcome.moved) {
          onPositions(previousPositions);
          setLayout((previous) => ({ ...previous, mode: previousMode }));
        } else if (outcome.positions.length) {
          onPositions(
            outcome.positions.map((item) => ({
              id: item.id,
              ...clampStoredPosition(item.x, item.y),
            })),
          );
        }
      });
    }
  }

  /** 应用基于当前显示器与阴阳师场景的推荐快捷网格（只改列数与对齐，绝不改宽高）。 */
  function handleQuickPreset(rawId: string): void {
    if (busy) return;
    const patch = gridQuickPresetPatch(rawId);
    if (!patch) return;
    setShowActual(false);
    setLayout((prev) => ({ ...prev, ...patch }));
  }

  return {
    showActual,
    setShowActual,
    activePresetId: resolveActiveQuickPreset(layout),
    setCustomPositions,
    handleQuickPreset,
    handlePlanEdit: () => setShowActual(false),
  };
}
