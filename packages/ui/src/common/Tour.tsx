/** @file 标准分步漫游式引导控制器（自适应移位跟随、缺失目标降级与全键盘操控）。 */
import { useCallback, useEffect, useRef, useState } from "react";
import { TourOverlay } from "./TourOverlay.tsx";
import {
  computeTourStepGeometry,
  resolveStepElement,
  type TourOverlayGeometry,
  type TourProps,
} from "./tour-model.ts";

export type { TourProps, TourStep } from "./tour-model.ts";

/** 渲染对标 AntD Tour / ElTour 的分步漫游式引导组件。 */
export function Tour({
  open,
  steps,
  currentStep,
  defaultStep = 0,
  onStepChange,
  onClose,
  onFinish,
  missingTargetStrategy = "center-card",
  maskClosable = true,
}: TourProps) {
  const [internalStep, setInternalStep] = useState(defaultStep);
  const popoverRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);

  const activeIdx = Math.max(
    0,
    Math.min(steps.length - 1, currentStep ?? internalStep),
  );
  const activeStep = steps[activeIdx];

  const [geometry, setGeometry] = useState<TourOverlayGeometry>(() => ({
    spotlight: null,
    popoverTop: 120,
    popoverLeft: 120,
    arrowSide: "top",
    arrowOffsetPx: 24,
  }));

  const goStep = useCallback(
    (next: number): void => {
      const clamped = Math.max(0, Math.min(steps.length - 1, next));
      if (currentStep === undefined) setInternalStep(clamped);
      onStepChange?.(clamped);
    },
    [currentStep, onStepChange, steps.length],
  );

  const handleNext = useCallback((): void => {
    if (activeIdx >= steps.length - 1) {
      onFinish?.();
      onClose();
    } else {
      goStep(activeIdx + 1);
    }
  }, [activeIdx, goStep, onClose, onFinish, steps.length]);

  const measureAndPosition = useCallback(
    (allowScroll: boolean): void => {
      if (!open || !activeStep || typeof window === "undefined") return;
      const targetEl = resolveStepElement(activeStep.target);
      if (
        !targetEl &&
        missingTargetStrategy === "skip" &&
        activeIdx < steps.length - 1
      ) {
        goStep(activeIdx + 1);
        return;
      }
      const pW = popoverRef.current?.offsetWidth || 336;
      const pH =
        popoverRef.current?.offsetHeight || (activeStep.cover ? 220 : 156);
      setGeometry(
        computeTourStepGeometry(
          activeStep,
          targetEl,
          { width: pW, height: pH },
          { width: window.innerWidth, height: window.innerHeight },
          allowScroll,
        ),
      );
    },
    [activeIdx, activeStep, goStep, missingTargetStrategy, open, steps.length],
  );

  useEffect(() => {
    if (!open) return undefined;
    triggerRef.current = document.activeElement as HTMLElement | null;
    return () => {
      triggerRef.current?.focus?.();
    };
  }, [open]);

  useEffect(() => {
    if (!open || !activeStep) return undefined;
    measureAndPosition(true);
    popoverRef.current?.focus();

    const onViewportChange = (): void => measureAndPosition(false);
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowRight" || e.key === "Enter") {
        e.preventDefault();
        handleNext();
      } else if (e.key === "ArrowLeft" && activeIdx > 0) {
        e.preventDefault();
        goStep(activeIdx - 1);
      }
    };

    window.addEventListener("resize", onViewportChange);
    window.addEventListener("scroll", onViewportChange, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("resize", onViewportChange);
      window.removeEventListener("scroll", onViewportChange, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [
    activeIdx,
    activeStep,
    goStep,
    handleNext,
    measureAndPosition,
    onClose,
    open,
  ]);

  if (!open || !activeStep || typeof document === "undefined") return null;

  return (
    <TourOverlay
      step={activeStep}
      stepIndex={activeIdx}
      totalSteps={steps.length}
      geometry={geometry}
      popoverRef={popoverRef}
      maskClosable={maskClosable}
      onPrev={() => goStep(activeIdx - 1)}
      onNext={handleNext}
      onJumpTo={goStep}
      onClose={onClose}
    />
  );
}
