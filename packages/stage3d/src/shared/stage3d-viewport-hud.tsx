/** @file Stage3DViewport 背景底纹与顶部/底部 HUD 徽章浮层。 */
import type { CSSProperties } from "react";
import { Button } from "@zaiji/ui";
import type { Stage3DQualityProfile, StageBackdropSurface } from "../types.ts";

const HUD_PILL_STYLE: CSSProperties = {
  position: "absolute",
  zIndex: 2,
  padding: "4px 9px",
  borderRadius: "var(--z-radius-ctrl)",
  background: "var(--z-bg-overlay)",
  border: "1px solid var(--z-border-default)",
  color: "var(--z-text-2)",
  pointerEvents: "none",
};

/** 三种视口背景材质样式表。 */
export const VIEWPORT_SURFACE_STYLES: Readonly<
  Record<StageBackdropSurface, CSSProperties>
> = {
  night: {
    background:
      "radial-gradient(ellipse 68% 54% at 50% 38%, rgba(146,66,96,0.38) 0%, rgba(46,24,58,0.86) 55%, rgba(14,10,24,0.98) 100%)",
  },
  theme: { background: "var(--z-bg-canvas)" },
  transparent: {
    backgroundImage:
      "radial-gradient(var(--z-border-subtle) 1px, transparent 1px)",
    backgroundSize: "14px 14px",
  },
};

/** 视口顶部画质指标与底部操作提示/视角重置按钮浮层。 */
export function Stage3DViewportHud(props: {
  readonly profile: Stage3DQualityProfile;
  readonly labelText: string;
  readonly activeAction: string;
  readonly onResetCamera: () => void;
}) {
  return (
    <>
      <div
        className="z-num"
        style={{ ...HUD_PILL_STYLE, top: 10, left: 10, fontSize: 10 }}
      >
        <div>
          <strong style={{ color: "var(--z-brand-primary)" }}>
            {props.profile.shortLabel}
          </strong>{" "}
          · {props.profile.pixelBudgetText}
        </div>
        <div>
          {props.labelText} · {props.activeAction}
        </div>
      </div>
      <span
        style={{
          ...HUD_PILL_STYLE,
          bottom: 10,
          left: 10,
          borderRadius: 9999,
          fontSize: 11,
        }}
      >
        左键 360° 旋转 · 滚轮缩放 · 右键扇形菜单
      </span>
      <div style={{ position: "absolute", bottom: 10, right: 10, zIndex: 2 }}>
        <Button size="sm" variant="secondary" onClick={props.onResetCamera}>
          重置视角
        </Button>
      </div>
    </>
  );
}
