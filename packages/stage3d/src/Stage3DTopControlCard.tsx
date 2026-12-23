/** @file Stage3DStudio 顶部三行五维控制卡（角色大类 / 皮肤五态 / 式神背景或阴阳师御灵）。 */
import { Badge, Card } from "@zaiji/ui";
import { Stage3DCharacterPicker } from "./Stage3DCharacterPicker.tsx";
import { Stage3DTotemSelector } from "./onmyoji/Stage3DTotemSelector.tsx";
import { ONMYOJI_CHARACTER_BUNDLES } from "./onmyoji/totem-registry.ts";
import { Stage3DSkinSelector } from "./shared/Stage3DSkinSelector.tsx";
import { Stage3DBackdropSelector } from "./shikigami/Stage3DBackdropSelector.tsx";
import { SHIKIGAMI_CHARACTER_BUNDLES } from "./shikigami/shiranui-backdrop.ts";
import type {
  Stage3DModelSpec,
  Stage3DPreviewState,
  Stage3DQualityTier,
  StageBackdropSurface,
  StageBackdropTriggerMode,
  StageCharacterBundle,
  StageSkinBundle,
  TotemDisplayMode,
} from "./types.ts";

/** Stage3DTopControlCard 属性。 */
export interface Stage3DTopControlCardProps {
  readonly model?: Stage3DModelSpec;
  readonly branch: "shikigami" | "onmyoji";
  readonly effectiveBranch: "shikigami" | "onmyoji";
  readonly curHero: StageCharacterBundle;
  readonly curSkin: StageSkinBundle;
  readonly quality: Stage3DQualityTier;
  readonly stageState: Stage3DPreviewState;
  readonly backdropId: string;
  readonly bgTrigger: StageBackdropTriggerMode;
  readonly totemId: string;
  readonly totemMode: TotemDisplayMode;
  readonly surface: StageBackdropSurface;
  readonly onSwitchBranch: (b: "shikigami" | "onmyoji") => void;
  readonly onSelectHero: (id: string) => void;
  readonly onSelectSkin: (id: string) => void;
  readonly onQualityChange: (q: Stage3DQualityTier) => void;
  readonly onStageStateChange: (s: Stage3DPreviewState) => void;
  readonly onBackdropChange: (id: string) => void;
  readonly onBgTriggerChange: (m: StageBackdropTriggerMode) => void;
  readonly onTotemChange: (id: string) => void;
  readonly onTotemModeChange: (m: TotemDisplayMode) => void;
  readonly onSurfaceChange: (s: StageBackdropSurface) => void;
}

/** 渲染顶部角色/皮肤/背景或御灵组合面板。 */
export function Stage3DTopControlCard(props: Stage3DTopControlCardProps) {
  const { model, effectiveBranch, curHero, curSkin } = props;
  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {!model ? (
        <>
          <Stage3DCharacterPicker
            branch={props.branch}
            onBranchChange={props.onSwitchBranch}
            shikigamiBundles={SHIKIGAMI_CHARACTER_BUNDLES}
            onmyojiBundles={ONMYOJI_CHARACTER_BUNDLES}
            activeHeroId={curHero.id}
            onSelectHero={props.onSelectHero}
            quality={props.quality}
            onQualityChange={props.onQualityChange}
          />
          <Stage3DSkinSelector
            skins={curHero.skins}
            activeSkinId={curSkin.id}
            onSkinChange={props.onSelectSkin}
            stageState={props.stageState}
            onStageStateChange={props.onStageStateChange}
          />
        </>
      ) : (
        <div
          style={{ display: "flex", justifyContent: "space-between", gap: 8 }}
        >
          <strong>
            {model.name} · {model.skinTitle}
          </strong>
          <Badge tone="info">
            {model.branch === "shikigami" ? "式神舞台" : "阴阳师舞台"}
          </Badge>
        </div>
      )}
      {effectiveBranch === "shikigami" ? (
        <Stage3DBackdropSelector
          backdrops={curSkin.backdrops}
          activeBackdropId={props.backdropId}
          onBackdropChange={props.onBackdropChange}
          triggerMode={props.bgTrigger}
          onTriggerModeChange={props.onBgTriggerChange}
          surface={props.surface}
          onSurfaceChange={props.onSurfaceChange}
        />
      ) : (
        <Stage3DTotemSelector
          supportedTotemIds={
            model?.branch === "onmyoji"
              ? model.supportedTotemIds
              : (curHero.supportedTotemIds ?? ["shinryu"])
          }
          activeTotemId={props.totemId}
          onTotemChange={props.onTotemChange}
          displayMode={props.totemMode}
          onDisplayModeChange={props.onTotemModeChange}
          surface={props.surface}
          onSurfaceChange={props.onSurfaceChange}
        />
      )}
    </Card>
  );
}
