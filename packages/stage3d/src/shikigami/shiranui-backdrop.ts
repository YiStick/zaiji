/** @file 式神分支基准实模与不知火「蝶步韶华」背景淡入状态计算。 */
import type { ShikigamiStageModel } from "../types.ts";
import {
  SHIKIGAMI_CHARACTER_BUNDLES,
  SHIRANUI_CLIPS,
} from "./shikigami-bundles.ts";

export { SHIKIGAMI_CHARACTER_BUNDLES };

/** 不知火专属舞蹈触发动作集合（仅在此集合动作期间淡入背景与蝶群）。 */
export const SHIRANUI_DANCE_ACTIONS: ReadonlySet<string> = new Set([
  "book",
  "book2",
]);

/** 内置式神分支基准实模清单。 */
export const SHIKIGAMI_STAGE_MODELS: readonly ShikigamiStageModel[] = [
  {
    id: "shiranui-butterfly",
    branch: "shikigami",
    name: "不知火",
    skinTitle: "蝶步韶华",
    glbUrl: "pet-model://localhost/shiranui/shiranui.glb",
    scale: 1,
    yaw: 0,
    actions: SHIRANUI_CLIPS.map((c) => c.id),
    backdropId: "shiranui-butterfly",
    propBindings: [
      {
        propId: "folding-fan",
        boneName: "Bip01_R_Hand",
        triggerActions: ["book", "book2"],
      },
    ],
    voiceLines: [
      { action: "idle", text: "离岛的夜风，今夜也格外温柔呢。" },
      { action: "book", text: "月影婆娑，且随离岛之风共舞一曲吧。" },
      { action: "book2", text: "星火满天，愿此舞能为你照亮长夜。" },
    ],
  },
] as const;

/** 计算不知火孔明灯与水月背景的平滑淡入淡出不透明度（仅 book/book2 渐显，其余渐隐归零）。 */
export function computeShiranuiBackdropOpacity(
  actionName: string,
  prevOpacity: number,
  blendWeight: number,
): number {
  const clampedPrev = Math.max(0, Math.min(1, prevOpacity));
  const w = Math.max(0, Math.min(1, blendWeight));
  const target = SHIRANUI_DANCE_ACTIONS.has(actionName) ? 1 : 0;
  const next = clampedPrev + (target - clampedPrev) * w;
  return next < 0.001 ? 0 : Math.min(1, Number(next.toFixed(4)));
}
