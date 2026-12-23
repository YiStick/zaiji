/** @file 漫游式引导步骤卡片内部排版、圆点步进器与操作栏。 */
import { Button } from "../base/Button.tsx";
import { IconButton } from "../base/IconButton.tsx";
import type { TourStep } from "./tour-model.ts";

/** TourCardBody 内部卡片渲染属性。 */
export interface TourCardBodyProps {
  readonly titleId: string;
  readonly step: TourStep;
  readonly stepIndex: number;
  readonly totalSteps: number;
  readonly onPrev: () => void;
  readonly onNext: () => void;
  readonly onJumpTo: (index: number) => void;
  readonly onClose: () => void;
}

/** 渲染漫游引导气泡卡封面图槽、正文与底部圆点导航栏。 */
export function TourCardBody({
  titleId,
  step,
  stepIndex,
  totalSteps,
  onPrev,
  onNext,
  onJumpTo,
  onClose,
}: TourCardBodyProps) {
  const isLast = stepIndex >= totalSteps - 1;

  return (
    <>
      {step.cover && (
        <div
          style={{
            overflow: "hidden",
            borderRadius:
              "calc(var(--z-radius-card) - 1px) calc(var(--z-radius-card) - 1px) 0 0",
            borderBottom: "1px solid var(--z-border-subtle)",
          }}
        >
          {step.cover}
        </div>
      )}

      <div
        style={{
          padding: 14,
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: 10,
                fontWeight: 700,
                fontFamily: "var(--z-font-mono)",
                color: "var(--z-brand-primary)",
                letterSpacing: "0.04em",
              }}
            >
              {step.badge ?? `STEP ${String(stepIndex + 1).padStart(2, "0")}`}
            </div>
            <div
              id={titleId}
              style={{
                fontSize: "var(--z-type-group)",
                fontWeight: 700,
                marginTop: 2,
              }}
            >
              {step.title}
            </div>
          </div>
          <IconButton
            label="关闭漫游引导"
            icon="close"
            size="sm"
            onClick={onClose}
          />
        </div>

        <div
          style={{
            fontSize: "var(--z-type-control)",
            lineHeight: 1.55,
            color: "var(--z-text-2)",
          }}
        >
          {step.description}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            paddingTop: 8,
            borderTop: "1px solid var(--z-border-subtle)",
          }}
        >
          <div style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            {Array.from({ length: totalSteps }).map((_, idx) => {
              const active = idx === stepIndex;
              return (
                <button
                  key={idx}
                  type="button"
                  aria-label={`跳至第 ${idx + 1} 步`}
                  onClick={() => onJumpTo(idx)}
                  className="z-tour-dot z-focusable"
                  style={{
                    transform: active ? "scaleX(1)" : "scaleX(0.375)",
                    background: active
                      ? "var(--z-brand-primary)"
                      : "var(--z-border-strong)",
                    opacity: active ? 1 : 0.55,
                  }}
                />
              );
            })}
            <span
              className="z-num"
              style={{ fontSize: 11, color: "var(--z-text-3)", marginLeft: 4 }}
            >
              {stepIndex + 1} / {totalSteps}
            </span>
          </div>

          <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            {!isLast && (
              <Button variant="ghost" size="sm" onClick={onClose}>
                跳过
              </Button>
            )}
            {stepIndex > 0 && (
              <Button variant="secondary" size="sm" onClick={onPrev}>
                上一步
              </Button>
            )}
            <Button variant="primary" size="sm" onClick={onNext}>
              {isLast ? "完成导览" : "下一步"}
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
