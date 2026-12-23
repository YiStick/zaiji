/** @file 多开方案的纯数据结构与跨页面共享类型，不依赖 React 或持久化实现。 */
import type { LayoutSettings } from './layout-types';
import type { WindowProfile } from './window-types';

/** 一套可保存、切换和一键启动的多开窗口方案。 */
export interface MultiPreset {
  /** 稳定方案标识，用于切换、排序和运行追踪。 */
  readonly id: string;
  /** 玩家辨识方案的名称，最多 40 字。 */
  readonly name: string;
  /** 可选场景备注，如“魂土三开”“超鬼王双开”。 */
  readonly description?: string;
  /** 置顶/常用标记，工作台优先展示置顶方案。 */
  readonly pinned: boolean;
  /** 最近修改时间戳（毫秒），用于同级排序。 */
  readonly updatedAt: number;
  /** 该方案包含的窗口配置列表（最多 50 个）。 */
  readonly profiles: WindowProfile[];
  /** 该方案使用的排列方式、列数、间距与留白。 */
  readonly layout: LayoutSettings;
  /** 该方案绑定的目标显示器设备名；空字符串表示自动取主屏。 */
  readonly monitorId: string;
}

/** 持久化在客户端设置文件中的方案仓库快照。 */
export interface MultiPresetsStoreData {
  /** 固定数据版本号，防止未知版本被覆盖。 */
  readonly version: 1;
  /** 当前在多开窗口页选中的方案标识。 */
  readonly activeId: string;
  /** 已保存的全部方案，至少保留 1 套、最多 20 套。 */
  readonly presets: MultiPreset[];
}

/** 工作台迷你 SVG 预览中的单个窗口矩形。 */
export interface PresetPreviewRect {
  /** 窗口配置标识与完整显示标题。 */
  readonly id: string;
  readonly title: string;
  /** 缩略图内紧凑显示的序号或短名称。 */
  readonly shortLabel: string;
  /** 相对目标显示器工作区原点的外框坐标与尺寸。 */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** 该窗口是否超出工作区范围。 */
  readonly overflow: boolean;
}

/** 工作台方案卡所需的迷你显示器与排列预览数据。 */
export interface PresetMiniPreview {
  /** 显示器完整分辨率，用作 SVG viewBox。 */
  readonly screenWidth: number;
  readonly screenHeight: number;
  /** 工作区在显示器内的偏移与可用尺寸。 */
  readonly workX: number;
  readonly workY: number;
  readonly workWidth: number;
  readonly workHeight: number;
  /** 面向用户展示的显示器摘要名称。 */
  readonly monitorLabel: string;
  /** 原目标显示器当前是否离线。 */
  readonly monitorOffline: boolean;
  /** 是否存在任意窗口越界或接缝冲突。 */
  readonly hasOverflow: boolean;
  /** 全部勾选窗口的预览矩形集合。 */
  readonly rects: PresetPreviewRect[];
}

/** 单个方案在当前时刻的实时运行统计。 */
export interface PresetRunSummary {
  /** 方案内总窗口数与已勾选参与启动的窗口数。 */
  readonly total: number;
  readonly selected: number;
  /** 已勾选窗口中正在运行、确认可启动和状态待确认的数量。 */
  readonly running: number;
  readonly startable: number;
  readonly unknown: number;
  /** 聚合运行态：空闲、部分运行、全部运行或确认中。 */
  readonly status: 'idle' | 'partial' | 'running' | 'unknown';
}

/** 工作台或跨页启动方案时的真实进度快照。 */
export interface PresetLaunchProgress {
  /** 当前正在执行的方案标识与名称。 */
  readonly presetId: string;
  readonly presetName: string;
  /** 队列总窗口数、已创建数和已就绪数。 */
  readonly total: number;
  readonly created: number;
  readonly ready: number;
  /** 当前处理的窗口序号与标题。 */
  readonly current: number;
  readonly title: string;
  /** 当前执行阶段文案。 */
  readonly stage: string;
  /** 最终排列是否已完成。 */
  readonly layoutDone: boolean;
}
