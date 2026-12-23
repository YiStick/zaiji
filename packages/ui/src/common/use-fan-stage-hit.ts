/** @file 扇形菜单舞台零盲区命中与抗微移点击交互 Hook。 */
import { useRef, type MouseEvent, type RefObject } from "react";
import { hitTestFanBlade } from "./fan-menu-geometry.ts";
import type { FanLayoutResult, FanMenuItem } from "./fan-menu-types.ts";

/** 扇形菜单舞台交互 Hook 入参。 */
export interface UseFanStageHitParams {
  /** 扇面几何布局结果。 */
  readonly layout: FanLayoutResult;
  /** 当前层级扇叶条目列表。 */
  readonly items: readonly FanMenuItem[];
  /** 当前激活（高亮）扇叶索引。 */
  readonly activeIdx: number;
  /** 悬停可用扇叶时的激活索引回调。 */
  readonly onHoverIndex: (index: number) => void;
  /** 命中可用扇叶时的触发回调。 */
  readonly onTriggerItem: (item: FanMenuItem) => void;
}

/** 扇形菜单舞台交互 Hook 返回句柄。 */
export interface UseFanStageHitResult {
  /** 挂载到 `.z-fan-stage` 根容器的 DOM 引用。 */
  readonly stageRef: RefObject<HTMLDivElement | null>;
  /** 清空当前按压扇叶记录（直接点击扇面/节点/圆枢后防重复触发）。 */
  readonly resetPressedIdx: () => void;
  /** 舞台按下事件：记录初始命中扇叶索引或圆枢标记。 */
  readonly handleStageMouseDown: (e: MouseEvent<HTMLDivElement>) => void;
  /** 舞台移动事件：掠过扇叶间隙时按极坐标实时同步高亮索引。 */
  readonly handleStageMouseMove: (e: MouseEvent<HTMLDivElement>) => void;
  /** 舞台点击兜底：处理跨节点微移与缝隙透明圆层命中。 */
  readonly handleStageClick: (e: MouseEvent<HTMLDivElement>) => void;
}

/** 判断事件落点是否位于圆心枢轴按钮内部。 */
function isInsideHub(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(".z-fan-hub") !== null;
}

/** 从目标元素或最近祖先读取 `data-fan-idx` 扇叶索引，不存在或越界返回 -1。 */
function readBladeIdxAttr(target: EventTarget | null, count: number): number {
  if (!(target instanceof Element)) return -1;
  const raw = target.closest("[data-fan-idx]")?.getAttribute("data-fan-idx");
  if (raw == null) return -1;
  const idx = Number.parseInt(raw, 10);
  return Number.isInteger(idx) && idx >= 0 && idx < count ? idx : -1;
}

/** 封装扇形菜单舞台的极坐标悬停同步、按压追踪与跨节点微移点击兜底逻辑。 */
export function useFanStageHit({
  layout,
  items,
  activeIdx,
  onHoverIndex,
  onTriggerItem,
}: UseFanStageHitParams): UseFanStageHitResult {
  const stageRef = useRef<HTMLDivElement>(null);
  const pressedIdxRef = useRef<number | null>(null);

  const hitStagePoint = (clientX: number, clientY: number): number => {
    const stage = stageRef.current;
    if (!stage) return -1;
    return hitTestFanBlade(
      layout,
      stage.getBoundingClientRect(),
      clientX,
      clientY,
    );
  };

  const resetPressedIdx = (): void => {
    pressedIdxRef.current = null;
  };

  const handleStageMouseDown = (e: MouseEvent<HTMLDivElement>): void => {
    if (isInsideHub(e.target)) {
      pressedIdxRef.current = -1;
      return;
    }
    const attrIdx = readBladeIdxAttr(e.target, items.length);
    pressedIdxRef.current =
      attrIdx >= 0 ? attrIdx : hitStagePoint(e.clientX, e.clientY);
  };

  const handleStageMouseMove = (e: MouseEvent<HTMLDivElement>): void => {
    if (isInsideHub(e.target)) return;
    const idx = hitStagePoint(e.clientX, e.clientY);
    if (idx >= 0 && idx !== activeIdx && !items[idx]?.disabled) {
      onHoverIndex(idx);
    }
  };

  const handleStageClick = (e: MouseEvent<HTMLDivElement>): void => {
    const pressedIdx = pressedIdxRef.current;
    pressedIdxRef.current = null;
    if (isInsideHub(e.target) || pressedIdx === -1) return;

    const upIdx = hitStagePoint(e.clientX, e.clientY);
    if (upIdx < 0) return;

    const targetIdx =
      pressedIdx !== null && pressedIdx === upIdx ? pressedIdx : upIdx;
    const item = items[targetIdx];
    if (item && !item.disabled) {
      onTriggerItem(item);
    }
  };

  return {
    stageRef,
    resetPressedIdx,
    handleStageMouseDown,
    handleStageMouseMove,
    handleStageClick,
  };
}
