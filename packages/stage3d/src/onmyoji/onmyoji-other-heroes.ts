/** @file 阴阳师与英杰分支其余 5 位主角扩展皮肤与待机目录。 */
import type { StageBackdropOption, StageCharacterBundle } from "../types.ts";
import { createOnmyojiClip } from "./onmyoji-bundles.ts";

const NONE_BG: StageBackdropOption = {
  id: "none",
  label: "无背景模型（纯透明）",
  kind: "none",
  ready: true,
  desc: "仅显示主角与御灵 3D 模型，透明融入桌面",
};

const OTHER_HERO_SPECS = [
  {
    id: "kagura",
    name: "神乐",
    rarity: "阴阳师",
    portraitUrl: "/assets/roles/11.png",
    totemId: "hakuzosu",
    skinName: "初始 · 红枫纸伞",
    text: "通灵·疾风！请再助大家一臂之力。",
  },
  {
    id: "yorimitsu",
    name: "源赖光",
    rarity: "英杰",
    portraitUrl: "/assets/roles/15.png",
    totemId: "guibingbu",
    skinName: "初始 · 天下布武",
    text: "斩尽天下恶鬼，乃源氏之责！",
  },
  {
    id: "michinaga",
    name: "藤原道长",
    rarity: "英杰",
    portraitUrl: "/assets/roles/16.png",
    totemId: "cangyu",
    skinName: "初始 · 平安风雅",
    text: "此世即吾世，如满月无缺。",
  },
  {
    id: "yaobikuni",
    name: "八百比丘尼",
    rarity: "阴阳师",
    portraitUrl: "/assets/roles/12.png",
    totemId: "suzaku",
    skinName: "初始 · 苍之孔雀",
    text: "星之咒已落，命运正缓缓流转。",
  },
  {
    id: "hiromasa",
    name: "源博雅",
    rarity: "阴阳师",
    portraitUrl: "/assets/roles/13.png",
    totemId: "kokuhyo",
    skinName: "初始 · 朱雀弓影",
    text: "看好了，这一箭必中红心！",
  },
] as const;

/** 构建神乐、源赖光、藤原道长、八百比丘尼与源博雅的角色条目。 */
export function buildOtherOnmyojiBundles(): readonly StageCharacterBundle[] {
  return OTHER_HERO_SPECS.map((h) => ({
    id: h.id,
    branch: "onmyoji" as const,
    name: h.name,
    rarity: h.rarity,
    portraitUrl: h.portraitUrl,
    defaultTotemId: h.totemId,
    supportedTotemIds: [h.totemId],
    builtinLines: [
      {
        id: `b-${h.id}-1`,
        text: h.text,
        trigger: "idle",
        label: "常规待机 (idle)",
      },
    ],
    skins: [
      {
        id: `${h.id}-base`,
        name: h.skinName,
        badge: `${h.rarity}初始`,
        sizeText: "14.8 MB",
        installed: false,
        totalClipCount: 24,
        backdrops: [NONE_BG],
        clips: [
          createOnmyojiClip("idle", "庭院待机", "陪伴", "2.2s", false),
          createOnmyojiClip("skill1", "专属术法", "战斗", "2.6s", false),
        ],
      },
    ],
  }));
}
