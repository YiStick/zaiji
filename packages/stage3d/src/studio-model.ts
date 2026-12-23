/** @file Stage3DStudio 五维联动状态派生辅助纯函数。 */
import {
  ONMYOJI_CHARACTER_BUNDLES,
  ONMYOJI_STAGE_MODELS,
  resolveTotemVisibility,
} from "./onmyoji/totem-registry.ts";
import {
  SHIKIGAMI_CHARACTER_BUNDLES,
  SHIKIGAMI_STAGE_MODELS,
  computeShiranuiBackdropOpacity,
} from "./shikigami/shiranui-backdrop.ts";
import type {
  Stage3DModelSpec,
  Stage3DPreviewState,
  StageBackdropTriggerMode,
  StageCharacterBundle,
  StageDialogueEntry,
  StageSkinBundle,
  TotemDisplayMode,
} from "./types.ts";
import type { Stage3DLoadStatus } from "./useStage3DModel.ts";

/** 根据当前分支、角色与皮肤 ID 解析激活角色包与皮肤包。 */
export function resolveActiveHeroAndSkin(
  branch: "shikigami" | "onmyoji",
  heroId: string,
  skinId: string,
): { hero: StageCharacterBundle; skin: StageSkinBundle } {
  const bundles =
    branch === "shikigami"
      ? SHIKIGAMI_CHARACTER_BUNDLES
      : ONMYOJI_CHARACTER_BUNDLES;
  const hero = bundles.find((b) => b.id === heroId) ?? bundles[0]!;
  const skin = hero.skins.find((s) => s.id === skinId) ?? hero.skins[0]!;
  return { hero, skin };
}

/** 根据受控 model 或五维选择态生成待加载的模型规格。 */
export function buildActiveModelSpec(
  model: Stage3DModelSpec | undefined,
  hero: StageCharacterBundle,
  skin: StageSkinBundle,
): Stage3DModelSpec | null {
  if (model) return model;
  if (!skin.installed || !skin.glbUrl) return null;
  if (hero.branch === "shikigami") {
    return {
      ...SHIKIGAMI_STAGE_MODELS[0]!,
      id: skin.id,
      name: hero.name,
      skinTitle: skin.name,
      glbUrl: skin.glbUrl,
      actions: skin.clips.map((c) => c.id),
    };
  }
  return {
    ...ONMYOJI_STAGE_MODELS[0]!,
    id: skin.id,
    name: hero.name,
    skinTitle: skin.name,
    glbUrl: skin.glbUrl,
    actions: skin.clips.map((c) => c.id),
    defaultTotemId: hero.defaultTotemId ?? "shinryu",
    supportedTotemIds: hero.supportedTotemIds ?? ["shinryu"],
  };
}

/** 计算舞台最终展示 5 态。 */
export function resolveStudioPreviewState(
  manualState: Stage3DPreviewState | null,
  hasControlledModel: boolean,
  skinInstalled: boolean,
  loadStatus: Stage3DLoadStatus,
): Stage3DPreviewState {
  if (manualState) return manualState;
  if (!hasControlledModel && !skinInstalled) return "uninstalled";
  if (loadStatus === "loading") return "loading";
  if (loadStatus === "error") return "error";
  return "ready";
}

/** 匹配当前动作对应的气泡台词文本。 */
export function matchStudioDialogue(
  override: { text: string; tag: string } | null,
  model: Stage3DModelSpec | undefined,
  activeAction: string,
  autoSpeak: boolean,
  mergedLines: readonly StageDialogueEntry[],
): { text: string; tag: string } | null {
  if (override) return override.text ? override : null;
  if (model) {
    const hit = model.voiceLines?.find((v) => v.action === activeAction);
    return hit ? { text: hit.text, tag: activeAction } : null;
  }
  if (!autoSpeak) return null;
  const hit =
    mergedLines.find((l) => l.trigger === activeAction) ?? mergedLines[0];
  return hit ? { text: hit.text, tag: hit.label } : null;
}

/** 计算背景不透明度与御灵显隐布尔值。 */
export function resolveBranchSceneFlags(
  branch: "shikigami" | "onmyoji",
  backdropId: string,
  bgTrigger: StageBackdropTriggerMode,
  totemMode: TotemDisplayMode,
  activeAction: string,
): { backdropOpacity: number; totemVisible: boolean } {
  const backdropOpacity =
    branch === "shikigami" && backdropId !== "none"
      ? bgTrigger === "always"
        ? 1
        : computeShiranuiBackdropOpacity(activeAction, 0, 1)
      : 0;
  const totemVisible =
    branch === "onmyoji" && resolveTotemVisibility(totemMode, activeAction);
  return { backdropOpacity, totemVisible };
}
