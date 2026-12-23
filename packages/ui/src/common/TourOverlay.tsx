/** @file 标准漫游式引导视觉遮罩层：SVG 圆角聚光灯镂空平滑移位与指向箭头气泡外壳。 */
import { useId, type CSSProperties, type RefObject } from "react";
import { createPortal } from "react-dom";
import { TourCardBody } from "./TourCardBody.tsx";
import type { TourOverlayGeometry, TourStep } from "./tour-model.ts";

export type { TourOverlayGeometry } from "./tour-model.ts";

/** TourOverlay 内部渲染属性。 */
export interface TourOverlayProps {
  readonly step: TourStep;
  readonly stepIndex: number;
  readonly totalSteps: number;
  readonly geometry: TourOverlayGeometry;
  readonly popoverRef: RefObject<HTMLDivElement | null>;
  readonly maskClosable: boolean;
  readonly onPrev: () => void;
  readonly onNext: () => void;
  readonly onJumpTo: (index: number) => void;
  readonly onClose: () => void;
}

/**
 * 渲染独立挂载在 --z-idx-tour(650) 的 SVG 镂空遮罩与漫游步骤气泡卡。
 * @param props 当前步骤、几何坐标与导航回调。
 * @returns Portal 节点。
 */
export function TourOverlay({
  step,
  stepIndex,
  totalSteps,
  geometry,
  popoverRef,
  maskClosable,
  onPrev,
  onNext,
  onJumpTo,
  onClose,
}: TourOverlayProps) {
  const maskId = useId();
  const titleId = useId();
  const spot = geometry.spotlight;

  const arrowStyle: CSSProperties =
    geometry.arrowSide === "top" || geometry.arrowSide === "bottom"
      ? { left: geometry.arrowOffsetPx }
      : { top: geometry.arrowOffsetPx };

  return createPortal(
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: "var(--z-idx-tour)",
        userSelect: "none",
      }}
    >
      <svg
        aria-hidden="true"
        style={{ width: "100%", height: "100%", display: "block" }}
      >
        <defs>
          <mask id={maskId}>
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            {spot && (
              <rect
                className="z-tour-cutout"
                x={spot.left}
                y={spot.top}
                width={spot.width}
                height={spot.height}
                rx={spot.rx}
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          fill="rgb(12 14 24 / 54%)"
          mask={`url(#${maskId})`}
          onClick={() => {
            if (maskClosable) onClose();
          }}
          style={{ pointerEvents: "auto" }}
        />
      </svg>

      {spot && (
        <div
          aria-hidden="true"
          className="z-tour-ring"
          style={{
            transform: `translate3d(${spot.left}px, ${spot.top}px, 0)`,
            width: spot.width,
            height: spot.height,
            borderRadius: spot.rx,
          }}
        />
      )}

      <div
        ref={popoverRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="z-tour-popover"
        style={{
          transform: `translate3d(${geometry.popoverLeft}px, ${geometry.popoverTop}px, 0)`,
          outline: "none",
        }}
      >
        {spot && (
          <div
            aria-hidden="true"
            className="z-tour-arrow"
            data-side={geometry.arrowSide}
            style={arrowStyle}
          />
        )}
        <TourCardBody
          titleId={titleId}
          step={step}
          stepIndex={stepIndex}
          totalSteps={totalSteps}
          onPrev={onPrev}
          onNext={onNext}
          onJumpTo={onJumpTo}
          onClose={onClose}
        />
      </div>
    </div>,
    document.body,
  );
}
