/** @file 双分支五维正交组合 3D 角色舞台工作台 Stage3DStudio。 */
import { Stage3DMainSplit } from "./Stage3DMainSplit.tsx";
import { Stage3DTopControlCard } from "./Stage3DTopControlCard.tsx";
import { Stage3DDialoguePanel } from "./shared/Stage3DDialoguePanel.tsx";
import type {
  Stage3DModelLoader,
  Stage3DModelSpec,
  Stage3DQualityTier,
  StageDialogueEntry,
} from "./types.ts";
import { useStage3DStudioController } from "./useStage3DStudioController.ts";

/** Stage3DStudio 组合舞台属性（model 省略时启用完整五维角色切换工作台）。 */
export interface Stage3DStudioProps {
  readonly model?: Stage3DModelSpec;
  readonly loader?: Stage3DModelLoader;
  readonly defaultBranch?: "shikigami" | "onmyoji";
  readonly defaultQuality?: Stage3DQualityTier;
  readonly paused?: boolean;
  readonly width?: number;
  readonly height?: number;
  readonly onNotify?: (message: string) => void;
}

/** 渲染集成角色/皮肤/动作背景或御灵/全量动作检索/自定义台词的五维 3D 工作台。 */
export function Stage3DStudio({
  model,
  loader,
  defaultBranch = "shikigami",
  defaultQuality = "balanced",
  paused = false,
  width = 560,
  height = 420,
  onNotify,
}: Stage3DStudioProps) {
  const ctl = useStage3DStudioController({
    model,
    loader,
    defaultBranch,
    defaultQuality,
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <Stage3DTopControlCard
        model={model}
        branch={ctl.branch}
        effectiveBranch={ctl.effectiveBranch}
        curHero={ctl.curHero}
        curSkin={ctl.curSkin}
        quality={ctl.quality}
        stageState={ctl.resolvedStageState}
        backdropId={ctl.backdropId}
        bgTrigger={ctl.bgTrigger}
        totemId={ctl.totemId}
        totemMode={ctl.totemMode}
        surface={ctl.surface}
        onSwitchBranch={ctl.onSwitchBranch}
        onSelectHero={ctl.onSelectHero}
        onSelectSkin={ctl.setSkinId}
        onQualityChange={ctl.setQuality}
        onStageStateChange={ctl.setManualState}
        onBackdropChange={ctl.setBackdropId}
        onBgTriggerChange={ctl.setBgTrigger}
        onTotemChange={ctl.setTotemId}
        onTotemModeChange={ctl.setTotemMode}
        onSurfaceChange={ctl.setSurface}
      />

      <Stage3DMainSplit
        model={model}
        effectiveBranch={ctl.effectiveBranch}
        curHero={ctl.curHero}
        curSkin={ctl.curSkin}
        payload={ctl.payload}
        quality={ctl.quality}
        paused={paused}
        width={width}
        height={height}
        activeAction={ctl.activeAction}
        loopMode={ctl.loopMode}
        autoRotate={ctl.autoRotate}
        particles={ctl.particles}
        wireframe={ctl.wireframe}
        backdropOpacity={ctl.backdropOpacity}
        totemVisible={ctl.totemVisible}
        surface={ctl.surface}
        stageState={ctl.resolvedStageState}
        matchedVoice={ctl.matchedVoice}
        onToggleRotate={() => ctl.setAutoRotate((v) => !v)}
        onToggleParticles={() => ctl.setParticles((v) => !v)}
        onToggleWireframe={() => ctl.setWireframe((v) => !v)}
        onCloseVoice={() => ctl.setBubbleOverride({ text: "", tag: "" })}
        onStateAction={(st) => {
          if (st === "ready" && !ctl.curSkin.installed) {
            ctl.setSkinId(ctl.curHero.skins[0]!.id);
            ctl.setManualState(null);
          } else ctl.setManualState(st);
        }}
        onActionChange={(act) => {
          ctl.setBubbleOverride(null);
          ctl.setActiveAction(act);
        }}
        onLoopModeChange={ctl.setLoopMode}
        onNotify={onNotify}
      />

      {!model && (
        <Stage3DDialoguePanel
          heroName={ctl.curHero.name}
          lines={ctl.mergedLines}
          clips={ctl.curSkin.clips}
          autoSpeak={ctl.autoSpeak}
          onAutoSpeakChange={ctl.setAutoSpeak}
          onPreviewLine={(line) => {
            ctl.setBubbleOverride({ text: line.text, tag: line.label });
            if (line.trigger !== "any") ctl.setActiveAction(line.trigger);
          }}
          onAddCustomLine={(txt, trig) => {
            const entry: StageDialogueEntry = {
              id: `c-${Date.now()}`,
              text: txt,
              trigger: trig,
              label: trig === "any" ? "日常随机" : `绑定 ${trig}`,
              source: "custom",
            };
            ctl.setCustomLines((prev) => [entry, ...prev]);
            ctl.setBubbleOverride({ text: entry.text, tag: entry.label });
          }}
          onRemoveCustomLine={(id) =>
            ctl.setCustomLines((prev) => prev.filter((x) => x.id !== id))
          }
        />
      )}
    </div>
  );
}
