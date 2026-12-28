/** @file MonitorLayoutCanvas 单窗口交互卡片：展示 ⠿ 标题、右上角 X,Y、左下角 W×H 与右下角 ⤡ 缩放手柄。 */
import type { PointerEvent } from "react";
import type {
  ResolvedTileBox,
  WindowTileRect,
} from "./monitor-layout-types.ts";

/** MonitorLayoutTile 属性。 */
export interface MonitorLayoutTileProps {
  /** 规范化百分比位置与接缝折叠信息。 */
  readonly box: ResolvedTileBox;
  /** 原始或手势叠加后的窗口矩形数据（含像素坐标与宽高）。 */
  readonly tile: WindowTileRect;
  /** 是否为当前前置高亮窗口。 */
  readonly active: boolean;
  /** 是否正在拖拽或缩放。 */
  readonly dragging: boolean;
  /** 是否处于紧凑模式（窄侧栏自动精简内边距与角标）。 */
  readonly compact: boolean;
  /** 是否启用拖拽排布。 */
  readonly canMove: boolean;
  /** 是否启用右下角 ⤡ 缩放。 */
  readonly canResize: boolean;
  /** 是否全局禁用交互。 */
  readonly disabled: boolean;
  /** 点击选中回调。 */
  readonly onSelect?: (id: string) => void;
  /** 开始拖拽或缩放手势。 */
  readonly onStartGesture: (
    event: PointerEvent<HTMLElement>,
    tile: WindowTileRect,
    mode: "move" | "resize",
  ) => void;
  /** 指针移动更新手势。 */
  readonly onMoveGesture: (event: PointerEvent<HTMLElement>) => void;
  /** 指针抬起结束手势。 */
  readonly onEndGesture: (event: PointerEvent<HTMLElement>) => void;
  /** 指针取消手势（传入事件时按 pointerId 隔离异源触控取消）。 */
  readonly onCancelGesture: (event?: PointerEvent<HTMLElement>) => void;
}

/** 渲染真实比例显示器画布中的单个可交互窗口卡片（100% 还原 Playground 图二风格并向后兼容 button 语义）。 */
export function MonitorLayoutTile({
  box,
  tile,
  active,
  dragging,
  compact,
  canMove,
  canResize,
  disabled,
  onSelect,
  onStartGesture,
  onMoveGesture,
  onEndGesture,
  onCancelGesture,
}: MonitorLayoutTileProps) {
  const hasPixelRect =
    tile.x !== undefined &&
    tile.y !== undefined &&
    tile.width !== undefined &&
    tile.height !== undefined;
  const displayW = tile.clientWidth ?? tile.width;
  const displayH = tile.clientHeight ?? tile.height;
  const showMeta = hasPixelRect && !compact;

  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={box.label}
      aria-pressed={active}
      title={tile.tooltip}
      className="z-focusable z-monitor-tile"
      data-tile-id={box.id}
      data-active={active ? "true" : "false"}
      data-dragging={dragging ? "true" : undefined}
      data-flush={box.isFlush ? "true" : "false"}
      data-compact={compact ? "true" : "false"}
      data-interactive={canMove && !disabled ? "true" : "false"}
      onClick={() => {
        if (!disabled) onSelect?.(box.id);
      }}
      onPointerDown={(event) => onStartGesture(event, tile, "move")}
      onPointerMove={onMoveGesture}
      onPointerUp={onEndGesture}
      onPointerCancel={onCancelGesture}
      style={{
        position: "absolute",
        boxSizing: "border-box",
        left: `${box.leftPct}%`,
        top: `${box.topPct}%`,
        width: `${box.widthPct}%`,
        height: `${box.heightPct}%`,
        margin: 0,
        borderStyle: "solid",
        borderColor: active
          ? "var(--z-brand-primary)"
          : "var(--z-border-strong)",
        borderTopWidth: 1,
        borderLeftWidth: 1,
        borderRightWidth: box.collapseRight ? 0 : 1,
        borderBottomWidth: box.collapseBottom ? 0 : 1,
        borderRadius: box.isFlush ? 0 : 2,
        background: active ? "var(--z-brand-soft-bg)" : "var(--z-bg-surface)",
        boxShadow: active
          ? "inset 0 0 0 1px var(--z-brand-primary), var(--z-shadow-card)"
          : "none",
        zIndex: dragging ? 4 : active ? 2 : 0,
      }}
    >
      <span className="z-monitor-tile-top">
        <span className="z-monitor-tile-title">
          {canMove && !disabled && (
            <span className="z-monitor-tile-grip" aria-hidden="true">
              ⠿
            </span>
          )}
          <span className="z-monitor-tile-label">{box.label}</span>
        </span>
        {showMeta && (
          <span className="z-monitor-tile-pos z-num" data-win-pos="true">
            {Math.round(tile.x ?? 0)},{Math.round(tile.y ?? 0)}
          </span>
        )}
      </span>

      {hasPixelRect && (showMeta || (canResize && !disabled)) && (
        <span className="z-monitor-tile-bottom">
          <span className="z-monitor-tile-size z-num" data-win-size="true">
            {displayW !== undefined && displayH !== undefined
              ? `${Math.round(displayW)}×${Math.round(displayH)}`
              : ""}
          </span>
          {canResize && !disabled && (
            <span
              data-mon-resize={box.id}
              title="拖拽右下角缩放窗口宽高"
              className="z-monitor-resize-handle"
              onClick={(event) => event.stopPropagation()}
              onPointerDown={(event) => onStartGesture(event, tile, "resize")}
              onPointerMove={onMoveGesture}
              onPointerUp={onEndGesture}
              onPointerCancel={onCancelGesture}
            >
              ⤡
            </span>
          )}
        </span>
      )}
    </button>
  );
}
