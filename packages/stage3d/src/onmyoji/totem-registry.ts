/** @file 阴阳师与英杰分支基准模型、六大御灵注册表与显隐判定规则。 */
import type { OnmyojiStageModel, TotemDisplayMode } from "../types.ts";
import {
  ONMYOJI_CHARACTER_BUNDLES,
  SEIMEI_CHILD_CLIPS,
} from "./onmyoji-bundles.ts";

export { ONMYOJI_CHARACTER_BUNDLES };

/** 御灵元数据契约。 */
export interface OnmyojiTotemMeta {
  readonly id: string;
  readonly name: string;
  readonly ownerId: string;
}

/** 阴阳师与英杰专属御灵注册表。 */
export const ONMYOJI_TOTEMS: readonly OnmyojiTotemMeta[] = [
  { id: "shinryu", name: "神龙", ownerId: "seimei-child" },
  { id: "hakuzosu", name: "白藏主", ownerId: "kagura" },
  { id: "kokuhyo", name: "黑豹", ownerId: "hiromasa" },
  { id: "suzaku", name: "孔雀", ownerId: "yaobikuni" },
  { id: "guibingbu", name: "鬼兵部", ownerId: "yorimitsu" },
  { id: "cangyu", name: "苍玉之使", ownerId: "michinaga" },
] as const;

const CAST_TRIGGER_ACTIONS: ReadonlySet<string> = new Set([
  "cast",
  "spell",
  "summon",
  "skill",
  "skill0",
  "skill1",
  "skill3",
]);

/** 内置阴阳师分支基准实模清单（幼年晴明 · 少时之约）。 */
export const ONMYOJI_STAGE_MODELS: readonly OnmyojiStageModel[] = [
  {
    id: "seimei-child",
    branch: "onmyoji",
    name: "晴明",
    skinTitle: "少时之约",
    glbUrl: "pet-model://localhost/seimei/seimei-child.glb",
    scale: 1,
    yaw: 0,
    actions: SEIMEI_CHILD_CLIPS.map((c) => c.id),
    defaultTotemId: "shinryu",
    supportedTotemIds: ["shinryu", "hakuzosu"],
    propBindings: [
      {
        propId: "seimei-fan",
        boneName: "Bip01_R_Hand",
        triggerActions: ["idle_s", "idle2", "skill1"],
      },
      {
        propId: "yard-desk",
        boneName: "Bip01_L_Hand",
        triggerActions: ["yard_idle_0"],
      },
    ],
    voiceLines: [
      { action: "idle_s", text: "星移斗转，今日庭院的风格外清朗呢。" },
      { action: "skill1", text: "急急如律令！言灵·守，护佑吾辈平安！" },
    ],
  },
] as const;

/** 判定阴阳师御灵在当前展示模式与动作下是否可见。 */
export function resolveTotemVisibility(
  mode: TotemDisplayMode,
  activeAction: string,
): boolean {
  if (mode === "hidden") return false;
  if (mode === "companion") return true;
  return CAST_TRIGGER_ACTIONS.has(activeAction);
}
