/** @file Stage3DStudio 五维工作台内部状态与回调聚合 Hook。 */
import { useEffect, useMemo, useState } from "react";
import { ONMYOJI_CHARACTER_BUNDLES } from "./onmyoji/totem-registry.ts";
import { SHIKIGAMI_CHARACTER_BUNDLES } from "./shikigami/shiranui-backdrop.ts";
import {
  buildActiveModelSpec,
  matchStudioDialogue,
  resolveActiveHeroAndSkin,
  resolveBranchSceneFlags,
  resolveStudioPreviewState,
} from "./studio-model.ts";
import type {
  Stage3DModelLoader,
  Stage3DModelSpec,
  Stage3DPreviewState,
  Stage3DQualityTier,
  StageBackdropSurface,
  StageBackdropTriggerMode,
  StageDialogueEntry,
  StageLoopMode,
  TotemDisplayMode,
} from "./types.ts";
import { useStage3DModel } from "./useStage3DModel.ts";

/** Stage3DStudio 状态控制输入。 */
export interface UseStage3DStudioInput {
  readonly model?: Stage3DModelSpec;
  readonly loader?: Stage3DModelLoader;
  readonly defaultBranch: "shikigami" | "onmyoji";
  readonly defaultQuality: Stage3DQualityTier;
}

/** 聚合五维角色、皮肤、动作、御灵/背景、画质与台词状态机。 */
export function useStage3DStudioController({
  model,
  loader,
  defaultBranch,
  defaultQuality,
}: UseStage3DStudioInput) {
  const [branch, setBranch] = useState<"shikigami" | "onmyoji">(
    model?.branch ?? defaultBranch,
  );
  const [heroId, setHeroId] = useState(
    defaultBranch === "onmyoji" ? "seimei" : "shiranui",
  );
  const [skinId, setSkinId] = useState(
    defaultBranch === "onmyoji" ? "seimei-child" : "shiranui-butterfly",
  );
  const [quality, setQuality] = useState<Stage3DQualityTier>(defaultQuality);
  const [loopMode, setLoopMode] = useState<StageLoopMode>("repeat");
  const [surface, setSurface] = useState<StageBackdropSurface>("transparent");
  const [backdropId, setBackdropId] = useState("shiranui-lantern-moon");
  const [bgTrigger, setBgTrigger] =
    useState<StageBackdropTriggerMode>("action");
  const [totemMode, setTotemMode] = useState<TotemDisplayMode>("cast-only");
  const [totemId, setTotemId] = useState("shinryu");
  const [autoRotate, setAutoRotate] = useState(false);
  const [particles, setParticles] = useState(true);
  const [wireframe, setWireframe] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [manualState, setManualState] = useState<Stage3DPreviewState | null>(
    null,
  );
  const [customLines, setCustomLines] = useState<readonly StageDialogueEntry[]>(
    [],
  );
  const [bubbleOverride, setBubbleOverride] = useState<{
    text: string;
    tag: string;
  } | null>(null);

  const { hero: curHero, skin: curSkin } = resolveActiveHeroAndSkin(
    branch,
    heroId,
    skinId,
  );
  const activeSpec = useMemo(
    () => buildActiveModelSpec(model, curHero, curSkin),
    [model, curHero, curSkin],
  );
  const effectiveBranch = model?.branch ?? curHero.branch;
  const [activeAction, setActiveAction] = useState<string>(
    model?.actions[0] ?? curSkin.clips[0]?.id ?? "idle",
  );

  useEffect(() => {
    setActiveAction(
      model ? (model.actions[0] ?? "idle") : (curSkin.clips[0]?.id ?? "idle"),
    );
    if (model?.branch === "onmyoji") setTotemId(model.defaultTotemId);
    else if (curHero.defaultTotemId) setTotemId(curHero.defaultTotemId);
    setManualState(null);
    setBubbleOverride(null);
  }, [model, curHero, curSkin]);

  const { status, payload } = useStage3DModel(activeSpec, loader);
  const resolvedStageState = resolveStudioPreviewState(
    manualState,
    Boolean(model),
    curSkin.installed,
    status,
  );
  const mergedLines = useMemo<readonly StageDialogueEntry[]>(
    () => [
      ...customLines,
      ...curHero.builtinLines.map((l) => ({
        ...l,
        source: "builtin" as const,
      })),
    ],
    [customLines, curHero.builtinLines],
  );
  const matchedVoice = matchStudioDialogue(
    bubbleOverride,
    model,
    activeAction,
    autoSpeak,
    mergedLines,
  );
  const { backdropOpacity, totemVisible } = resolveBranchSceneFlags(
    effectiveBranch,
    backdropId,
    bgTrigger,
    totemMode,
    activeAction,
  );

  const onSwitchBranch = (b: "shikigami" | "onmyoji"): void => {
    setBranch(b);
    const f = (
      b === "shikigami"
        ? SHIKIGAMI_CHARACTER_BUNDLES
        : ONMYOJI_CHARACTER_BUNDLES
    )[0]!;
    setHeroId(f.id);
    setSkinId(f.skins[0]!.id);
  };

  const onSelectHero = (hid: string): void => {
    setHeroId(hid);
    const list =
      branch === "shikigami"
        ? SHIKIGAMI_CHARACTER_BUNDLES
        : ONMYOJI_CHARACTER_BUNDLES;
    const hit = list.find((x) => x.id === hid);
    if (hit?.skins[0]) setSkinId(hit.skins[0].id);
  };

  return {
    branch,
    effectiveBranch,
    curHero,
    curSkin,
    quality,
    setQuality,
    loopMode,
    setLoopMode,
    surface,
    setSurface,
    backdropId,
    setBackdropId,
    bgTrigger,
    setBgTrigger,
    totemMode,
    setTotemMode,
    totemId,
    setTotemId,
    autoRotate,
    setAutoRotate,
    particles,
    setParticles,
    wireframe,
    setWireframe,
    autoSpeak,
    setAutoSpeak,
    setSkinId,
    setManualState,
    customLines,
    setCustomLines,
    setBubbleOverride,
    activeAction,
    setActiveAction,
    payload,
    resolvedStageState,
    mergedLines,
    matchedVoice,
    backdropOpacity,
    totemVisible,
    onSwitchBranch,
    onSelectHero,
  };
}
