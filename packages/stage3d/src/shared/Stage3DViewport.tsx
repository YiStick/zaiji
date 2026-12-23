/** @file 透明清屏、5 态生命周期覆盖层与 4 档帧率节流视口 Stage3DViewport。 */
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { Button } from "@zaiji/ui";
import {
  STAGE3D_QUALITY_PROFILES,
  type Stage3DLoadedPayload,
  type Stage3DPreviewState,
  type Stage3DQualityTier,
  type StageBackdropSurface,
  type StageLoopMode,
} from "../types.ts";
import { Stage3DSpeechBubble } from "./Stage3DSpeechBubble.tsx";
import { Stage3DStateOverlay } from "./Stage3DStateOverlay.tsx";
import {
  mountStageViewport,
  type MountedViewportHandle,
} from "./viewport-controller.ts";

/** Stage3DViewport 组件属性。 */
export interface Stage3DViewportProps {
  readonly payload: Stage3DLoadedPayload | null;
  readonly quality?: Stage3DQualityTier;
  readonly paused?: boolean;
  readonly width?: number;
  readonly height?: number;
  readonly activeAction?: string;
  readonly loopMode?: StageLoopMode;
  readonly autoRotate?: boolean;
  readonly particlesEnabled?: boolean;
  readonly wireframe?: boolean;
  readonly backdropOpacity?: number;
  readonly totemVisible?: boolean;
  readonly surface?: StageBackdropSurface;
  readonly stageState?: Stage3DPreviewState;
  readonly skinSummaryText?: string;
  readonly speakerName?: string;
  readonly voiceText?: string | null;
  readonly voiceTag?: string;
  readonly onCloseVoice?: () => void;
  readonly onStateAction?: (next: Stage3DPreviewState) => void;
  readonly backdropOverlay?: ReactNode;
}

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

const SURFACE_STYLES: Readonly<Record<StageBackdropSurface, CSSProperties>> = {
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

/** 渲染集成 5 态容错浮层、HUD、实底台词气泡与轨道相机的 3D 视口。 */
export function Stage3DViewport(p: Stage3DViewportProps) {
  const quality = p.quality ?? "balanced";
  const width = p.width ?? 520;
  const height = p.height ?? 420;
  const surface = p.surface ?? "transparent";
  const speakerName = p.speakerName ?? "桌崽";
  const labelText = p.skinSummaryText ?? speakerName;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const handleRef = useRef<MountedViewportHandle | null>(null);
  const qualityRef = useRef<Stage3DQualityTier>(quality);
  qualityRef.current = quality;
  const profile = STAGE3D_QUALITY_PROFILES[quality];
  const dynState = {
    activeAction: p.activeAction ?? "idle",
    loopMode: p.loopMode ?? "repeat",
    autoRotate: p.autoRotate ?? false,
    particlesEnabled: p.particlesEnabled ?? true,
    wireframe: p.wireframe ?? false,
    backdropOpacity: p.backdropOpacity ?? 0,
    totemVisible: p.totemVisible ?? false,
    paused: p.paused ?? false,
  };
  const dynStateRef = useRef(dynState);
  dynStateRef.current = dynState;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !p.payload) {
      handleRef.current = null;
      return undefined;
    }
    const mounted = mountStageViewport(
      canvas,
      p.payload,
      qualityRef.current,
      width,
      height,
      dynStateRef.current,
    );
    handleRef.current = mounted;
    return () => {
      mounted?.dispose();
      handleRef.current = null;
    };
  }, [p.payload, width, height]);

  useEffect(() => {
    handleRef.current?.setQuality(quality);
  }, [quality]);

  const syncKey = `${dynState.activeAction}|${dynState.loopMode}|${dynState.autoRotate}|${dynState.particlesEnabled}|${dynState.wireframe}|${dynState.backdropOpacity}|${dynState.totemVisible}|${dynState.paused}`;
  useEffect(() => {
    handleRef.current?.syncState(dynStateRef.current);
  }, [syncKey]);

  return (
    <div
      role="region"
      aria-label="3D 角色渲染舞台"
      data-surface={surface}
      style={{
        position: "relative",
        width: "100%",
        maxWidth: width,
        height,
        borderRadius: "var(--z-radius-card)",
        border: "1px solid var(--z-border-default)",
        overflow: "hidden",
        userSelect: "none",
        ...SURFACE_STYLES[surface],
      }}
    >
      {p.backdropOverlay}
      <canvas
        ref={canvasRef}
        style={{
          display: "block",
          width: "100%",
          height: "100%",
          cursor: "grab",
        }}
      />
      <Stage3DStateOverlay
        stageState={p.stageState ?? "ready"}
        labelText={labelText}
        onStateAction={p.onStateAction}
      />
      <div
        className="z-num"
        style={{ ...HUD_PILL_STYLE, top: 10, left: 10, fontSize: 10 }}
      >
        <div>
          <strong style={{ color: "var(--z-brand-primary)" }}>
            {profile.shortLabel}
          </strong>{" "}
          · {profile.pixelBudgetText}
        </div>
        <div>
          {labelText} · {dynState.activeAction}
        </div>
      </div>
      <Stage3DSpeechBubble
        speakerName={speakerName}
        text={p.voiceText ?? null}
        triggerTag={p.voiceTag}
        onClose={p.onCloseVoice}
      />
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
        <Button
          size="sm"
          variant="secondary"
          onClick={() => handleRef.current?.resetCamera()}
        >
          重置视角
        </Button>
      </div>
    </div>
  );
}
