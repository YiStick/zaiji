/** @file 统一管理自适应网格尺寸同步：左侧卡片实时展示自适应尺寸、手动改宽高自动退出自适应、支持一键写回设定。 */
import { useMemo } from 'react';
import { computeAutofitSizeMap } from '../model/autofit-sync';
import { resolveGridOptions } from '../model/grid-options';
import type { Geometry } from '../model/layout-types';
import type { WindowFrame } from '../model/window-frames';
import type { WindowChange, WindowProfile } from '../model/window-types';
import { usePureMode } from './usePureMode';
import type { useWindowLayout } from './useWindowLayout';

/** Hook 入参。 */
interface UseAutofitSizeSyncArgs {
  readonly profiles: WindowProfile[];
  readonly runningIds: ReadonlySet<string>;
  readonly layoutController: ReturnType<typeof useWindowLayout>;
  readonly geometries: Record<string, Geometry>;
  readonly frames: readonly WindowFrame[];
  readonly onUpdateProfile: (id: string, change: WindowChange) => void;
}

/** 协调窗口卡片尺寸、画布 ⤡ 缩放与自适应网格的双向同步，杜绝左右尺寸不一致。 */
export function useAutofitSizeSync({
  profiles,
  runningIds,
  layoutController,
  geometries,
  frames,
  onUpdateProfile,
}: UseAutofitSizeSyncArgs) {
  const { pureMode } = usePureMode();
  const { layout, setLayout, screens, resize } = layoutController;
  const isAutofit = layout.mode === 'grid' && resolveGridOptions(layout).gridStyle === 'autofit';

  const autofitSizes = useMemo(
    () =>
      computeAutofitSizeMap({
        profiles,
        layout,
        monitor: screens.monitor,
        geometries,
        frames,
        pureMode,
      }),
    [frames, geometries, layout, profiles, pureMode, screens.monitor],
  );

  function exitAutofitIfNeeded(): void {
    if (isAutofit) {
      setLayout((prev) => ({ ...prev, gridStyle: 'columns' }));
    }
  }

  /** 单窗设置或卡片修改字段：若手动修改宽高则自动退出自适应网格，确保画布立刻同步新尺寸。 */
  function handleProfileUpdate(id: string, change: WindowChange): void {
    onUpdateProfile(id, change);
    if ('width' in change || 'height' in change) exitAutofitIfNeeded();
  }

  /** 画布右下角 ⤡ 缩放手柄松手回调：保存新尺寸、退出自适应防止反弹、运行中同步原生尺寸。 */
  function handleCanvasResize(id: string, width: number, height: number): void {
    onUpdateProfile(id, { width, height });
    exitAutofitIfNeeded();
    if (runningIds.has(id)) {
      const target = profiles.find((profile) => profile.id === id);
      if (target) void resize({ ...target, width, height });
    }
  }

  /** 一键将当前自适应网格计算出的宽高写回所有已勾选窗口的持久化设定。 */
  function handleSyncAutofitSizes(): void {
    for (const [id, size] of Object.entries(autofitSizes)) {
      onUpdateProfile(id, { width: size.width, height: size.height });
    }
  }

  return {
    autofitSizes,
    handleProfileUpdate,
    handleCanvasResize,
    handleSyncAutofitSizes:
      Object.keys(autofitSizes).length > 0 ? handleSyncAutofitSizes : undefined,
  };
}
