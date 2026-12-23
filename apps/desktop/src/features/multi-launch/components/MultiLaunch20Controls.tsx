/** @file 游戏多开 2.0 顶栏控制簇：3 步漫游导览与真实启动期负载自动上报（多屏画布已统一至页面主预览）。 */
import { useEffect, useState } from 'react';
import type { TourStep } from '@zaiji/ui';
import { Button, Tour } from '@zaiji/ui';
import { updateWorkloadState } from '../../../shared/stores/workload-store';
import type { Geometry, LayoutMonitor, LayoutSettings } from '../model/layout-types';
import type { MultiCanvasWindowItem } from '../model/monitor-canvas-tiles';
import type { WindowFrame } from '../model/window-frames';

export type { MultiCanvasWindowItem } from '../model/monitor-canvas-tiles';

/** MultiLaunch20Controls 组件属性。 */
export interface MultiLaunch20ControlsProps {
  /** 当前方案的窗口配置列表（保留入参兼容调用方）。 */
  readonly profiles?: readonly MultiCanvasWindowItem[];
  /** 是否正处于多开启动或排列等重负载操作期间。 */
  readonly launching: boolean;
  /** 可选目标显示器（兼容保留）。 */
  readonly monitor?: LayoutMonitor | null;
  /** 可选当前排列参数（兼容保留）。 */
  readonly layout?: LayoutSettings;
  /** 可选运行窗口实测几何映射（兼容保留）。 */
  readonly geometries?: Record<string, Geometry>;
  /** 可选窗口外框装饰缓存列表（兼容保留）。 */
  readonly frames?: readonly WindowFrame[];
  /** 可选页面级前置高亮窗口标识（兼容保留）。 */
  readonly focusedWindowId?: string | null;
  /** 可选切换前置窗口回调（兼容保留）。 */
  readonly onFocusWindow?: (id: string) => void;
}

const MULTI_LAUNCH_TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'ml-setup',
    target: '.multi-setup-grid',
    badge: 'STEP 01 · 启动基座',
    title: '游戏目录、画质音频与多开方案',
    description: '在此核对安装目录、固定比例/高 DPI、账号绑定档案与一键切换多开方案。',
    placement: 'bottom',
  },
  {
    id: 'ml-list',
    target: '.multi-content-layout',
    badge: 'STEP 02 · 独立实例',
    title: '窗口勾选、批量拉起与前置控制',
    description: '支持逐窗启停或对勾选项执行批量启动、批量前置与安全关闭。',
    placement: 'top',
  },
  {
    id: 'ml-layout',
    target: '#multi-window-settings',
    badge: 'STEP 03 · 排布引擎',
    title: '交互显示器画布、快捷版式与多屏排列',
    description: '在右侧画布或放大编辑中直接拖拽排布与缩放窗口，支持快捷版式与多显示器自动适配。',
    placement: 'left',
  },
];

/** 渲染多开页顶栏漫游导览按钮，并在真实启动期间自动同步负载状态。
 * @param props 启动负载状态及兼容属性。
 * @returns 顶栏导览按钮与导览组件。
 */
export function MultiLaunch20Controls({ launching }: MultiLaunch20ControlsProps) {
  const [tourOpen, setTourOpen] = useState(false);

  useEffect(() => {
    updateWorkloadState({ multiLaunching: launching });
    return () => {
      updateWorkloadState({ multiLaunching: false });
    };
  }, [launching]);

  return (
    <div className="multi-20-controls">
      <Button size="sm" variant="ghost" onClick={() => setTourOpen(true)}>
        多开导览
      </Button>
      <Tour open={tourOpen} steps={MULTI_LAUNCH_TOUR_STEPS} onClose={() => setTourOpen(false)} />
    </div>
  );
}
