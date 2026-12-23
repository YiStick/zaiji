/** @file 100% 实底无缝尾尖对话气泡原语（供引导提示与 3D 陪伴角色台词共用）。 */
import type { CSSProperties, ReactNode } from "react";

/** 气泡尾尖指向方位。 */
export type SpeechTailSide = "bottom" | "top" | "left" | "right" | "none";

/** SpeechBubble 组件属性。 */
export interface SpeechBubbleProps {
  /** 尾尖指向方位，默认 'bottom'。 */
  readonly tailSide?: SpeechTailSide;
  /** 可选发言角色名徽标。 */
  readonly speaker?: ReactNode;
  /** 台词或说明正文。 */
  readonly children: ReactNode;
  /** 附加类名。 */
  readonly className?: string;
  /** 附加样式。 */
  readonly style?: CSSProperties;
}

/**
 * 渲染带实底旋转尾尖的对话气泡框。
 * @param props 尾尖方向、角色名与台词。
 * @returns SpeechBubble 节点。
 */
export function SpeechBubble({
  tailSide = "bottom",
  speaker,
  children,
  className,
  style,
}: SpeechBubbleProps) {
  const tailStyle: CSSProperties | null =
    tailSide === "none"
      ? null
      : tailSide === "bottom"
        ? {
            bottom: -5.5,
            left: 20,
            borderBottom: "1px solid var(--z-border-default)",
            borderRight: "1px solid var(--z-border-default)",
          }
        : tailSide === "top"
          ? {
              top: -5.5,
              left: 20,
              borderTop: "1px solid var(--z-border-default)",
              borderLeft: "1px solid var(--z-border-default)",
            }
          : tailSide === "left"
            ? {
                left: -5.5,
                top: 14,
                borderBottom: "1px solid var(--z-border-default)",
                borderLeft: "1px solid var(--z-border-default)",
              }
            : {
                right: -5.5,
                top: 14,
                borderTop: "1px solid var(--z-border-default)",
                borderRight: "1px solid var(--z-border-default)",
              };

  return (
    <div
      className={
        className
          ? `z-speech-bubble z-stamp-font ${className}`
          : "z-speech-bubble z-stamp-font"
      }
      style={style}
    >
      {speaker && (
        <div
          style={{
            fontSize: 11,
            fontWeight: 700,
            color: "var(--z-brand-primary)",
            marginBottom: 4,
          }}
        >
          {speaker}
        </div>
      )}
      <div>{children}</div>
      {tailStyle && (
        <span
          aria-hidden="true"
          style={{
            position: "absolute",
            width: 10,
            height: 10,
            background: "var(--z-bg-overlay)",
            transform: "rotate(45deg)",
            pointerEvents: "none",
            ...tailStyle,
          }}
        />
      )}
    </div>
  );
}
