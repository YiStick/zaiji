/** @file 指针拖拽排序 Hook 与浮空归位层的共享类型契约。 */
import type {
  CSSProperties,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from "react";

/** 拖拽槽位矩形快照（与 DOMRect 数值字段同构，用于零重排几何计算）。 */
export interface SortableRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

/** 单个条目相对其初始槽位的视觉位移量（px）。 */
export interface SortableDisplacement {
  readonly dx: number;
  readonly dy: number;
}

/** 浮空拖拽跟随层实时状态快照（供 SortableOverlay 消费）。 */
export interface PointerSortableActiveDrag {
  /** 当前拖拽的条目唯一标识。 */
  readonly id: string;
  /** 拖拽启动瞬间源条目的初始视口矩形。 */
  readonly initialRect: SortableRect;
  /** 指针相对按下起点的水平位移（px）。 */
  readonly deltaX: number;
  /** 指针相对按下起点的垂直位移（px）。 */
  readonly deltaY: number;
  /** 阶段：dragging 随光标浮空移动，settling 松手后向目标槽位平滑归位。 */
  readonly phase: "dragging" | "settling";
  /** 当前落点或归位目标槽位矩形。 */
  readonly settleTargetRect: SortableRect | null;
}

/** usePointerSortable 配置参数。 */
export interface UsePointerSortableOptions {
  /** 是否启用拖拽排序，默认 true。 */
  readonly enabled?: boolean;
  /** 进入拖拽激活态前的最小移动像素阈值，默认 0（按下抓手即生效）。 */
  readonly thresholdPx?: number;
  /** 可选条目标识顺序表，用于采集初始槽位并驱动单/多列 Grid 平滑让位。 */
  readonly items?: readonly string[];
  /** 松手且落点与源项不同时同步触发重排回调。 */
  readonly onReorder: (sourceId: string, targetId: string) => void;
}

/** getHandleProps 返回的拖拽抓手交互属性。 */
export interface PointerSortableHandleProps {
  readonly "data-sort-handle": string;
  readonly onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
  readonly onClick: (event: ReactMouseEvent<HTMLElement>) => void;
  readonly style: CSSProperties;
}

/** getItemProps 返回的可排序项数据、状态与合成层让位样式属性。 */
export interface PointerSortableItemProps {
  readonly "data-sort-id": string;
  readonly "data-sort-group": string;
  readonly "data-dragging"?: "true";
  readonly "data-drag-over"?: "true";
  readonly "data-drag-settled"?: "true";
  readonly style?: CSSProperties;
}

/** usePointerSortable 返回值契约。 */
export interface PointerSortableResult {
  /** 当前正在拖拽的项标识，未拖拽时为 null。 */
  readonly draggingId: string | null;
  /** 当前悬停命中的目标项标识，无落点时为 null。 */
  readonly overId: string | null;
  /** 供 SortableOverlay 消费的浮空层实时状态，空闲时为 null。 */
  readonly activeDrag: PointerSortableActiveDrag | null;
  /** 刚刚完成重排落地的条目 id（用于短暂微亮确认反馈）。 */
  readonly settledId: string | null;
  /** 为拖拽抓手生成指针事件与触控/光标样式属性。 */
  readonly getHandleProps: (id: string) => PointerSortableHandleProps;
  /** 为列表/网格项容器生成数据标记、状态属性与让位 transform 样式。 */
  readonly getItemProps: (id: string) => PointerSortableItemProps;
}

/** 空矩形兜底常量（测试环境未模拟尺寸时使用）。 */
export const EMPTY_SORTABLE_RECT: SortableRect = {
  left: 0,
  top: 0,
  right: 0,
  bottom: 0,
  width: 0,
  height: 0,
};
