/** @file Stage3DStudio 中部双栏视口、右键扇形菜单与骨骼动作面板分栏容器。 */
import { useState } from "react";
import { Badge, Button, Card, FanMenu, SplitPane } from "@zaiji/ui";
import { Stage3DActionPanel } from "./shared/Stage3DActionPanel.tsx";
import { Stage3DViewport } from "./shared/Stage3DViewport.tsx";
import type {
  Stage3DLoadedPayload,
  Stage3DModelSpec,
  Stage3DPreviewState,
  Stage3DQualityTier,
  StageBackdropSurface,
  StageCharacterBundle,
  StageLoopMode,
  StageSkinBundle,
} from "./types.ts";

/** Stage3DMainSplit 属性。 */
export interface Stage3DMainSplitProps {
  readonly model?: Stage3DModelSpec;
  readonly effectiveBranch: "shikigami" | "onmyoji";
  readonly curHero: StageCharacterBundle;
  readonly curSkin: StageSkinBundle;
  readonly payload: Stage3DLoadedPayload | null;
  readonly quality: Stage3DQualityTier;
  readonly paused: boolean;
  readonly width: number;
  readonly height: number;
  readonly activeAction: string;
  readonly loopMode: StageLoopMode;
  readonly autoRotate: boolean;
  readonly particles: boolean;
  readonly wireframe: boolean;
  readonly backdropOpacity: number;
  readonly totemVisible: boolean;
  readonly surface: StageBackdropSurface;
  readonly stageState: Stage3DPreviewState;
  readonly matchedVoice: { readonly text: string; readonly tag: string } | null;
  readonly onToggleRotate: () => void;
  readonly onToggleParticles: () => void;
  readonly onToggleWireframe: () => void;
  readonly onCloseVoice: () => void;
  readonly onStateAction: (st: Stage3DPreviewState) => void;
  readonly onActionChange: (act: string) => void;
  readonly onLoopModeChange: (mode: StageLoopMode) => void;
  readonly onNotify?: (msg: string) => void;
}

/** 渲染 56/44 黄金比例视口工具头、右键扇形菜单与全量动作面板。 */
export function Stage3DMainSplit(p: Stage3DMainSplitProps) {
  const { model, effectiveBranch, curHero, curSkin } = p;
  const [fanPos, setFanPos] = useState<{ x: number; y: number } | null>(null);
  const clips = model
    ? model.actions.map((a) => ({
        id: a,
        label: a,
        cat: "表演" as const,
        dur: "2.0s",
        playable: true,
      }))
    : curSkin.clips;

  const playableClips = clips.filter((c) => c.playable).slice(0, 6);
  const heroTitle = model?.name ?? curHero.name;

  return (
    <SplitPane
      preset="56-44"
      primary={
        <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <strong style={{ fontSize: 13 }}>Stage3DViewport</strong>
              <Badge tone="brand">
                {effectiveBranch === "shikigami" ? "式神舞台" : "阴阳师舞台"}
              </Badge>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {(
                [
                  ["自动旋转", p.autoRotate, p.onToggleRotate],
                  ["星火粒子", p.particles, p.onToggleParticles],
                  ["线框", p.wireframe, p.onToggleWireframe],
                ] as const
              ).map(([lbl, on, fn]) => (
                <Button
                  key={lbl}
                  size="sm"
                  variant={on ? "primary" : "secondary"}
                  onClick={fn}
                >
                  {lbl}
                </Button>
              ))}
            </div>
          </div>
          <div
            onContextMenu={(e) => {
              e.preventDefault();
              setFanPos({ x: e.clientX || 320, y: e.clientY || 320 });
            }}
          >
            <Stage3DViewport
              payload={p.payload}
              quality={p.quality}
              paused={p.paused}
              width={p.width}
              height={p.height}
              activeAction={p.activeAction}
              loopMode={p.loopMode}
              autoRotate={p.autoRotate}
              particlesEnabled={p.particles}
              wireframe={p.wireframe}
              backdropOpacity={p.backdropOpacity}
              totemVisible={p.totemVisible}
              surface={p.surface}
              stageState={p.stageState}
              skinSummaryText={
                model
                  ? `${model.name} · ${model.skinTitle}`
                  : `${curHero.name} · ${curSkin.name}`
              }
              speakerName={heroTitle}
              voiceText={p.matchedVoice?.text ?? null}
              voiceTag={p.matchedVoice?.tag}
              onCloseVoice={p.onCloseVoice}
              onStateAction={p.onStateAction}
            />
          </div>
          <FanMenu
            open={fanPos !== null}
            anchorPoint={fanPos ?? { x: 0, y: 0 }}
            onClose={() => setFanPos(null)}
            centerLabel={heroTitle}
            ariaLabel="桌崽舞台扇形右键菜单"
            items={[
              {
                id: "clips",
                label: "切换动作",
                children: playableClips.map((c) => ({
                  id: `act-${c.id}`,
                  label: c.label,
                  onSelect: () => p.onActionChange(c.id),
                })),
              },
              {
                id: "rotate",
                label: p.autoRotate ? "停止旋转" : "自动旋转",
                onSelect: p.onToggleRotate,
              },
              {
                id: "particles",
                label: p.particles ? "关闭星火" : "开启星火",
                onSelect: p.onToggleParticles,
              },
              {
                id: "wire",
                label: p.wireframe ? "实体渲染" : "线框检视",
                onSelect: p.onToggleWireframe,
              },
              {
                id: "send",
                label: "同步至桌宠",
                onSelect: () =>
                  p.onNotify?.(
                    `已同步「${heroTitle} → ${p.activeAction}」至桌面独立宠窗`,
                  ),
              },
            ]}
          />
        </Card>
      }
      secondary={
        <Stage3DActionPanel
          clips={clips}
          totalClipCount={model ? model.actions.length : curSkin.totalClipCount}
          activeAction={p.activeAction}
          onActionChange={p.onActionChange}
          loopMode={p.loopMode}
          onLoopModeChange={p.onLoopModeChange}
          onSendToPet={
            p.onNotify
              ? (act) =>
                  p.onNotify!(
                    `已发送「${curHero.name} → ${act}」至桌面独立宠窗`,
                  )
              : undefined
          }
        />
      }
    />
  );
}
