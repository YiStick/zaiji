/** @file 透明清屏、5 态生命周期覆盖层与单画布持久 WebGLRenderer 视口 Stage3DViewport。 */
import { useEffect, useRef, type ReactNode } from "react";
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
  Stage3DViewportHud,
  VIEWPORT_SURFACE_STYLES,
} from "./stage3d-viewport-hud.tsx";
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

/** 渲染集成 5 态容错浮层、HUD、实底台词气泡与轨道相机的 3D 视口。 */
export function Stage3DViewport(p: Stage3DViewportProps) {
  const quality = p.quality ?? "balanced";
  const width = p.width ?? 520;
  const height = p.height ?? 420;
  const surface = p.surface ?? "transparent";
  const speakerName = p.speakerName ?? "桌崽";
  const labelText = p.skinSummaryText ?? speakerName;
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const handleRef = useRef<MountedViewportHandle | null>(null);
  const qualityRef = useRef<Stage3DQualityTier>(quality);
  qualityRef.current = quality;
  const sizeRef = useRef({ width, height });
  sizeRef.current = { width, height };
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

  // 懒初始化单画布持久 WebGLRenderer：干运行无模型时不抢建上下文，首个模型就绪后跨换模/缩放全程复用同一渲染器直至卸载。
  useEffect(() => {
    return () => {
      handleRef.current?.dispose();
      handleRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (handleRef.current) {
      handleRef.current.setPayload(p.payload);
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas || !p.payload) return;
    const box = containerRef.current;
    const initW =
      box && box.clientWidth > 0 ? box.clientWidth : sizeRef.current.width;
    const initH =
      box && box.clientHeight > 0 ? box.clientHeight : sizeRef.current.height;
    handleRef.current = mountStageViewport(
      canvas,
      p.payload,
      qualityRef.current,
      initW,
      initH,
      dynStateRef.current,
    );
  }, [p.payload]);

  useEffect(() => {
    const box = containerRef.current;
    const syncSize = (): void => {
      const nextW = box && box.clientWidth > 0 ? box.clientWidth : width;
      const nextH = box && box.clientHeight > 0 ? box.clientHeight : height;
      handleRef.current?.resize(nextW, nextH);
    };
    syncSize();
    if (!box || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(syncSize);
    observer.observe(box);
    return () => observer.disconnect();
  }, [width, height]);

  useEffect(() => {
    handleRef.current?.setQuality(quality);
  }, [quality]);

  const syncKey = `${dynState.activeAction}|${dynState.loopMode}|${dynState.autoRotate}|${dynState.particlesEnabled}|${dynState.wireframe}|${dynState.backdropOpacity}|${dynState.totemVisible}|${dynState.paused}`;
  useEffect(() => {
    handleRef.current?.syncState(dynStateRef.current);
  }, [syncKey]);

  return (
    <div
      ref={containerRef}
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
        ...VIEWPORT_SURFACE_STYLES[surface],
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
      <Stage3DSpeechBubble
        speakerName={speakerName}
        text={p.voiceText ?? null}
        triggerTag={p.voiceTag}
        onClose={p.onCloseVoice}
      />
      <Stage3DViewportHud
        profile={profile}
        labelText={labelText}
        activeAction={dynState.activeAction}
        onResetCamera={() => handleRef.current?.resetCamera()}
      />
    </div>
  );
}
