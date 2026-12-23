/** @file 舞台与透明桌宠窗共用 100% 实底和风台词气泡 Stage3DSpeechBubble（零毛玻璃）。 */

/** Stage3DSpeechBubble 组件属性。 */
export interface Stage3DSpeechBubbleProps {
  readonly speakerName: string;
  readonly text: string | null;
  readonly triggerTag?: string;
  readonly onClose?: () => void;
}

/** 渲染右上角高遮蔽实底和风对话气泡，绝不透出复杂三维或桌面杂色。 */
export function Stage3DSpeechBubble({
  speakerName,
  text,
  triggerTag,
  onClose,
}: Stage3DSpeechBubbleProps) {
  if (!text) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: "absolute",
        top: 12,
        right: 12,
        zIndex: 2,
        maxWidth: 272,
        padding: "8px 12px",
        borderRadius: "var(--z-radius-card)",
        background: "var(--z-bg-overlay)",
        border: "1px solid var(--z-border-default)",
        boxShadow: "var(--z-shadow-card)",
        display: "flex",
        flexDirection: "column",
        gap: 4,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          fontSize: 10,
        }}
      >
        <span style={{ fontWeight: 700, color: "var(--z-brand-primary)" }}>
          {speakerName}
          {triggerTag ? (
            <span style={{ fontWeight: 500, opacity: 0.8 }}>
              {" "}
              · {triggerTag}
            </span>
          ) : null}
        </span>
        {onClose && (
          <button
            type="button"
            aria-label="隐藏台词气泡"
            onClick={onClose}
            className="z-focusable"
            style={{
              border: 0,
              background: "transparent",
              color: "var(--z-text-3)",
              fontSize: 11,
              cursor: "pointer",
              padding: "0 2px",
            }}
          >
            ✕
          </button>
        )}
      </div>
      <div
        style={{
          fontSize: 12,
          fontWeight: 500,
          lineHeight: 1.45,
          color: "var(--z-text-1)",
        }}
      >
        「{text}」
      </div>
    </div>
  );
}
