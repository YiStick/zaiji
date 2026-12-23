/** @file 多屏排布画布 MonitorLayoutCanvas 的显示器几何、工作区、交互回调与 DWM 内缩边框类型契约。 */
import type { ReactNode } from "react";

/** 默认参考显示器逻辑宽度（像素）。 */
export const DEFAULT_MONITOR_WIDTH = 1920;

/** 默认参考显示器逻辑高度（像素）。 */
export const DEFAULT_MONITOR_HEIGHT = 1080;

/** 显示器可用工作区矩形（相对显示器左上角的逻辑像素）。 */
export interface MonitorWorkArea {
  /** 工作区相对显示器左缘的水平偏移（像素）。 */
  readonly x: number;
  /** 工作区相对显示器顶缘的垂直偏移（像素）。 */
  readonly y: number;
  /** 工作区可用宽度（像素）。 */
  readonly width: number;
  /** 工作区可用高度（像素）。 */
  readonly height: number;
}

/** 窗口不可见外框内缩像素（如 Windows DWM 阴影边框），绘制时剥离以呈现可见内容区。 */
export interface WindowInsetBorders {
  /** 左侧不可见边框像素。 */
  readonly left: number;
  /** 顶部不可见边框像素。 */
  readonly top: number;
  /** 右侧不可见边框像素。 */
  readonly right: number;
  /** 底部不可见边框像素。 */
  readonly bottom: number;
}

/** 多开排布单窗口矩形预览节点（兼容旧百分比坐标与真实像素坐标及可见内缩边框）。 */
export interface WindowTileRect {
  /** 窗口稳定唯一标识。 */
  readonly id: string;
  /** 窗口展示标题。 */
  readonly label: string;
  /** 0..100 百分比水平起点（未提供像素坐标 x/y/width/height 时生效）。 */
  readonly xPct?: number;
  /** 0..100 百分比垂直起点（未提供像素坐标 x/y/width/height 时生效）。 */
  readonly yPct?: number;
  /** 0..100 百分比宽度（未提供像素坐标 x/y/width/height 时生效）。 */
  readonly wPct?: number;
  /** 0..100 百分比高度（未提供像素坐标 x/y/width/height 时生效）。 */
  readonly hPct?: number;
  /** 相对工作区左上角的物理/逻辑像素 X 起点（可为负以容纳 DWM 不可见左框）。 */
  readonly x?: number;
  /** 相对工作区左上角的物理/逻辑像素 Y 起点。 */
  readonly y?: number;
  /** 完整窗口外框像素宽度（含不可见边框）。 */
  readonly width?: number;
  /** 完整窗口外框像素高度（含不可见边框）。 */
  readonly height?: number;
  /** 可选游戏画面客户区宽度（用于卡片与顶栏显示真实画面尺寸）。 */
  readonly clientWidth?: number;
  /** 可选游戏画面客户区高度（用于卡片与顶栏显示真实画面尺寸）。 */
  readonly clientHeight?: number;
  /** 可选悬停提示文案（展示运行态与画面尺寸等补充信息）。 */
  readonly tooltip?: string;
  /** 可选单窗口级不可见边框内缩覆盖（未填项回退画布级 insetBorders 或 0）。 */
  readonly insetBorders?: Partial<WindowInsetBorders>;
}

/** 运行中窗口的实测外框虚线叠层描述（相对工作区像素）。 */
export interface MonitorActualOutline {
  /** 对应窗口唯一标识。 */
  readonly id: string;
  /** 相对工作区左上角的实测像素 X。 */
  readonly x: number;
  /** 相对工作区左上角的实测像素 Y。 */
  readonly y: number;
  /** 实测完整外框宽度（像素）。 */
  readonly width: number;
  /** 实测完整外框高度（像素）。 */
  readonly height: number;
  /** 可选实测 DWM 不可见边框。 */
  readonly insetBorders?: Partial<WindowInsetBorders>;
}

/** 画布顶栏快捷版式胶囊项（如 2×2、左主右二、三联）。 */
export interface MonitorLayoutPreset {
  /** 版式唯一标识。 */
  readonly id: string;
  /** 胶囊短标题。 */
  readonly label: string;
  /** 悬停说明。 */
  readonly title?: string;
}

/** 规范化后的显示器几何与工作区占比结果。 */
export interface ResolvedMonitorGeometry {
  /** 校验后的显示器逻辑宽度（像素）。 */
  readonly screenWidth: number;
  /** 校验后的显示器逻辑高度（像素）。 */
  readonly screenHeight: number;
  /** CSS aspect-ratio 表达式（如 "2560 / 1080"）。 */
  readonly aspectRatio: string;
  /** 钳制在屏幕范围内的可用工作区（像素）。 */
  readonly workArea: MonitorWorkArea;
  /** 是否存在任务栏或系统保留带。 */
  readonly hasReservedArea: boolean;
  /** 工作区在整块显示器画布中的百分比定位与尺寸。 */
  readonly workAreaPct: {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
  };
}

/** 规范化后的可见窗口瓦片布局与贴边折叠结果。 */
export interface ResolvedTileBox {
  /** 窗口唯一标识。 */
  readonly id: string;
  /** 窗口展示标题。 */
  readonly label: string;
  /** 相对工作区的可见左缘百分比。 */
  readonly leftPct: number;
  /** 相对工作区的可见顶缘百分比。 */
  readonly topPct: number;
  /** 相对工作区的可见宽度百分比。 */
  readonly widthPct: number;
  /** 相对工作区的可见高度百分比。 */
  readonly heightPct: number;
  /** 是否处于零间隙或贴边排布（取消圆角消除十字缺口）。 */
  readonly isFlush: boolean;
  /** 右侧接缝是否已被相邻瓦片左边框完整覆盖（折叠右边框防双线叠压）。 */
  readonly collapseRight: boolean;
  /** 底部接缝是否已被相邻瓦片顶边框完整覆盖（折叠底边框防双线叠压）。 */
  readonly collapseBottom: boolean;
}

/** MonitorLayoutCanvas 多显示器窗口排布画布属性（100% 向后兼容旧 props）。 */
export interface MonitorLayoutCanvasProps {
  /** 显示器名称标题。 */
  readonly monitorName: string;
  /** 分辨率或状态摘要文案。 */
  readonly resolutionText: string;
  /** 待预览的窗口瓦片列表（支持百分比或像素坐标及可见内缩边框）。 */
  readonly tiles: readonly WindowTileRect[];
  /** 当前选中高亮的窗口标识。 */
  readonly activeTileId?: string;
  /** 点击窗口瓦片时的选中回调。 */
  readonly onSelectTile?: (id: string) => void;
  /** 拖拽窗口松手后的坐标提交回调（相对工作区完整外框像素 X/Y）。 */
  readonly onMoveTile?: (id: string, x: number, y: number) => void;
  /** 拖拽窗口右下角 ⤡ 手柄松手后的尺寸提交回调（完整外框像素宽/高）。 */
  readonly onResizeTile?: (id: string, width: number, height: number) => void;
  /** 可选自定义拖拽吸附函数（用于接入宿主精确吸附算法）。 */
  readonly snapMove?: (
    id: string,
    x: number,
    y: number,
    tiles: readonly WindowTileRect[],
  ) => { readonly x: number; readonly y: number };
  /** 拖拽缩放时的最小外框宽度（像素，默认 320）。 */
  readonly minTileWidth?: number;
  /** 拖拽缩放时的最小外框高度（像素，默认 200）。 */
  readonly minTileHeight?: number;
  /** 可选缩放时锁定宽高比（如 16 / 9）。 */
  readonly resizeAspectRatio?: number;
  /** 是否禁用拖拽与缩放交互。 */
  readonly disabled?: boolean;
  /** 紧凑模式（用于窄侧栏，精简卡片内角标字号与显隐）。 */
  readonly compact?: boolean;
  /** 是否展示画布顶部选中窗口实时坐标与尺寸摘要。 */
  readonly showSelectedInfo?: boolean;
  /** 可选画布顶部快捷版式胶囊列表（如 2×2 / 左主右二 / 三联）。 */
  readonly layoutPresets?: readonly MonitorLayoutPreset[];
  /** 当前激活的快捷版式标识。 */
  readonly activePresetId?: string | null;
  /** 点击快捷版式胶囊回调。 */
  readonly onSelectPreset?: (presetId: string) => void;
  /** 可选运行窗口实测位置虚线叠层。 */
  readonly actualOutlines?: readonly MonitorActualOutline[];
  /** 可选底部操作提示文本。 */
  readonly footerHint?: string;
  /** 可选画布外层无障碍名称（默认 `${monitorName} 窗口排布预览`）。 */
  readonly stageAriaLabel?: string;
  /** 可选真实显示器逻辑宽度（像素），默认 1920，用于动态计算画布宽高比。 */
  readonly screenWidth?: number;
  /** 可选真实显示器逻辑高度（像素），默认 1080，用于动态计算画布宽高比。 */
  readonly screenHeight?: number;
  /** 可选可用工作区矩形（像素），小于整屏时在画布内区分任务栏与系统保留带。 */
  readonly workArea?: MonitorWorkArea;
  /** 可选画布级默认 DWM 不可见边框内缩像素，绘制可见内容区避免重叠错位。 */
  readonly insetBorders?: Partial<WindowInsetBorders>;
  /** 可选排列间距（像素）；设为 0 时显式启用单像素贴合边界模式。 */
  readonly gap?: number;
  /** 可选开启兜底前置切换条，便于在窗口重叠时一键选中被遮挡的底层窗口。 */
  readonly showTilePicker?: boolean;
  /** 可选均分列数（≥ 2 时在工作区内渲染淡色垂直列参考虚线）。 */
  readonly guideColumns?: number;
  /** 可选顶部右侧扩展操作节点（如「放大编辑」按钮）。 */
  readonly headerActions?: ReactNode;
  /** 可选渲染真实显示器外观外壳（窄边框与底座支架，内屏保持纯直角）。 */
  readonly showBezel?: boolean;
  /** 可选附加容器类名。 */
  readonly className?: string;
}
